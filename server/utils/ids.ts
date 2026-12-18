import crypto from 'node:crypto';

export function createId(prefix: string): string {
  const random = crypto.randomBytes(6).toString('hex');
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function createRequestId(): string {
  return `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
