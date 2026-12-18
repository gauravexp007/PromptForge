import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors.ts';

export interface TokenVerifier {
  verify(token: string): Promise<{ uid: string }>;
}

const SAFE_CLIENT_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface FirebaseIdTokenClaims {
  iss?: string;
  aud?: string;
  sub?: string;
  user_id?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const raw = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(raw) as T;
}

function decodeBase64UrlBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 3600;
}

export class FirebaseTokenVerifier implements TokenVerifier {
  private readonly projectId: string;
  private cachedCerts: Record<string, string> | null = null;
  private certsExpiresAt = 0;

  constructor(options: { projectId: string; certs?: Record<string, string>; ttlMs?: number }) {
    this.projectId = options.projectId;
    if (options.certs) {
      this.cachedCerts = options.certs;
      this.certsExpiresAt = Date.now() + (options.ttlMs ?? 3600_000);
    }
  }

  private async getPublicCertificates(forceRefresh = false): Promise<Record<string, string>> {
    if (!forceRefresh && this.cachedCerts && Date.now() < this.certsExpiresAt) {
      return this.cachedCerts;
    }

    const res = await fetch(FIREBASE_CERTS_URL);
    if (!res.ok) {
      throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
    this.cachedCerts = certs;
    this.certsExpiresAt = Date.now() + maxAgeSec * 1000;
    return certs;
  }

  async verify(token: string): Promise<{ uid: string }> {
    const trimmed = token.trim();
    if (!trimmed) {
      throw new Error('Empty bearer token');
    }

    const parts = trimmed.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed JWT token');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = decodeBase64UrlJson<JwtHeader>(encodedHeader);
    if (header.alg !== 'RS256' || !header.kid) {
      throw new Error('Invalid Firebase ID token algorithm or key ID');
    }

    let certs = await this.getPublicCertificates(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await this.getPublicCertificates(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw new Error('Unknown Firebase signing key ID');
    }

    const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
    const signature = decodeBase64UrlBuffer(encodedSignature);
    const isValid = crypto.verify('RSA-SHA256', signingInput, certPem, signature);
    if (!isValid) {
      throw new Error('Invalid Firebase ID token signature');
    }

    const claims = decodeBase64UrlJson<FirebaseIdTokenClaims>(encodedPayload);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expectedIssuer = `https://securetoken.google.com/${this.projectId}`;

    if (claims.aud !== this.projectId) {
      throw new Error('Invalid Firebase ID token audience');
    }
    if (claims.iss !== expectedIssuer) {
      throw new Error('Invalid Firebase ID token issuer');
    }
    if (typeof claims.exp !== 'number' || claims.exp <= nowSeconds) {
      throw new Error('Expired Firebase ID token');
    }
    if (typeof claims.iat !== 'number' || claims.iat > nowSeconds + 300) {
      throw new Error('Invalid Firebase ID token issued-at timestamp');
    }
    if (typeof claims.sub !== 'string' || !claims.sub.trim() || claims.sub.length > 128) {
      throw new Error('Missing Firebase user subject');
    }

    return { uid: claims.sub };
  }
}

export class NoopVerifier implements TokenVerifier {
  async verify(token: string): Promise<{ uid: string }> {
    const trimmed = token.trim();
    if (!trimmed) {
      throw new Error('Empty bearer token');
    }
    const safeTokenSegment = trimmed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'token-user';
    return { uid: `usr_${safeTokenSegment}` };
  }
}

export function createAuthMiddleware(verifier: TokenVerifier = new NoopVerifier()) {
  return async function authMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const authHeader = req.header('authorization');
      if (authHeader) {
        const match = authHeader.match(/^Bearer\s+(.+)$/i);
        if (!match) {
          next(
            new AppError({
              statusCode: 401,
              code: 'UNAUTHORIZED',
              message: 'Invalid Authorization header format. Expected Bearer token.',
            })
          );
          return;
        }

        try {
          const verified = await verifier.verify(match[1]);
          req.user = { id: verified.uid };
          next();
          return;
        } catch (err) {
          next(
            new AppError({
              statusCode: 401,
              code: 'UNAUTHORIZED',
              message: 'Invalid or expired authentication token.',
              cause: err,
            })
          );
          return;
        }
      }

      // Anonymous workspace partitioning via x-client-id (fallback "anon")
      const clientIdHeader = req.header('x-client-id')?.trim();
      const anonymousId =
        clientIdHeader && SAFE_CLIENT_ID.test(clientIdHeader) ? clientIdHeader : 'anon';

      req.user = { id: anonymousId };
      next();
    } catch (err) {
      next(err);
    }
  };
}
