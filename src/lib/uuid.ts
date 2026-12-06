const HEX_CHARS = '0123456789abcdef';

/**
 * Pure JS RFC 4122 v4 UUID generator that works in Hermes without native modules.
 * Uses `globalThis.crypto.getRandomValues` when available and falls back to
 * `Math.random()` when running in environments without Web Crypto.
 */
export function generateUuid(): string {
  const bytes = new Uint8Array(16);

  const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // RFC 4122 version 4 and variant 10xx bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  let uuid = '';
  for (let i = 0; i < 16; i += 1) {
    if (i === 4 || i === 6 || i === 8 || i === 10) {
      uuid += '-';
    }
    const byte = bytes[i];
    uuid += HEX_CHARS[(byte >>> 4) & 0x0f];
    uuid += HEX_CHARS[byte & 0x0f];
  }

  return uuid;
}

export const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
