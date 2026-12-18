import { getEncoding, type Tiktoken } from 'js-tiktoken';

let sharedEncoder: Tiktoken | null = null;
let encoderInitialized = false;

function getSharedEncoder(): Tiktoken | null {
  if (!encoderInitialized) {
    encoderInitialized = true;
    try {
      sharedEncoder = getEncoding('cl100k_base');
    } catch {
      sharedEncoder = null;
    }
  }
  return sharedEncoder;
}

export class TokenizerService {
  constructor() {
    // Eagerly initialize the shared cl100k_base encoder once per process
    // so live /tokens/count requests stay well under 20ms.
    getSharedEncoder();
  }

  public count(text: string): number {
    if (!text) return 0;
    const enc = getSharedEncoder();
    if (enc) {
      try {
        return enc.encode(text).length;
      } catch {
        // Fall through to deterministic heuristic
      }
    }
    return Math.max(1, Math.ceil(text.length / 4));
  }
}
