/**
 * Pure-TypeScript password-based backup encryption interoperable byte-for-byte
 * with Dart `lib/services/backup_crypto_service.dart`.
 * Algorithm: RFC 2898 PBKDF2-HMAC-SHA256 + RFC 8439 ChaCha20 + HMAC-SHA256 (Encrypt-then-MAC).
 */

export const ENVELOPE_FORMAT = 'medplaner-encrypted-v1';
export const KDF_NAME = 'PBKDF2-HMAC-SHA256';
export const CIPHER_NAME = 'ChaCha20-HMAC-SHA256';
export const DEFAULT_ITERATIONS = 60000;
export const SALT_LENGTH = 16;
export const NONCE_LENGTH = 12;
export const MIN_PASSWORD_LENGTH = 6;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export interface EncryptedBackupEnvelope {
  format: string;
  kdf: string;
  cipher: string;
  iterations: number;
  salt: string;
  nonce: string;
  ciphertext: string;
  mac: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  throw new Error('Brak bezpiecznego generatora liczb losowych w przeglądarce.');
}

function rotr32(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

function rotl32(x: number, n: number): number {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

export function sha256(data: Uint8Array): Uint8Array {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = data.length * 8;
  const padLen = ((56 - ((data.length + 1) % 64)) + 64) % 64;
  const totalLen = data.length + 1 + padLen + 8;
  const padded = new Uint8Array(totalLen);
  padded.set(data, 0);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
  const lenHigh = Math.floor(bitLen / 0x100000000) >>> 0;
  const lenLow = bitLen >>> 0;
  view.setUint32(totalLen - 8, lenHigh, false);
  view.setUint32(totalLen - 4, lenLow, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const s1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  const keyBlock = new Uint8Array(blockSize);
  if (key.length > blockSize) {
    keyBlock.set(sha256(key), 0);
  } else {
    keyBlock.set(key, 0);
  }

  const inner = new Uint8Array(blockSize + message.length);
  for (let i = 0; i < blockSize; i++) {
    inner[i] = keyBlock[i] ^ 0x36;
  }
  inner.set(message, blockSize);
  const innerHash = sha256(inner);

  const outer = new Uint8Array(blockSize + 32);
  for (let i = 0; i < blockSize; i++) {
    outer[i] = keyBlock[i] ^ 0x5c;
  }
  outer.set(innerHash, blockSize);
  return sha256(outer);
}

export function pbkdf2HmacSha256(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  dkLen: number,
): Uint8Array {
  const hLen = 32;
  const blocks = Math.ceil(dkLen / hLen);
  const out = new Uint8Array(blocks * hLen);

  for (let blockIndex = 1; blockIndex <= blocks; blockIndex++) {
    const blockInput = new Uint8Array(salt.length + 4);
    blockInput.set(salt, 0);
    blockInput[salt.length] = (blockIndex >>> 24) & 0xff;
    blockInput[salt.length + 1] = (blockIndex >>> 16) & 0xff;
    blockInput[salt.length + 2] = (blockIndex >>> 8) & 0xff;
    blockInput[salt.length + 3] = blockIndex & 0xff;

    let u = hmacSha256(password, blockInput);
    const t = new Uint8Array(u);

    for (let iter = 1; iter < iterations; iter++) {
      u = hmacSha256(password, u);
      for (let j = 0; j < hLen; j++) {
        t[j] ^= u[j];
      }
    }

    out.set(t, (blockIndex - 1) * hLen);
  }

  return out.slice(0, dkLen);
}

function quarterRound(s: Uint32Array, a: number, b: number, c: number, d: number): void {
  s[a] = (s[a] + s[b]) >>> 0;
  s[d] = rotl32(s[d] ^ s[a], 16);
  s[c] = (s[c] + s[d]) >>> 0;
  s[b] = rotl32(s[b] ^ s[c], 12);
  s[a] = (s[a] + s[b]) >>> 0;
  s[d] = rotl32(s[d] ^ s[a], 8);
  s[c] = (s[c] + s[d]) >>> 0;
  s[b] = rotl32(s[b] ^ s[c], 7);
}

function chacha20Block(key: Uint8Array, counter: number, nonce: Uint8Array): Uint8Array {
  const keyView = new DataView(key.buffer, key.byteOffset, key.byteLength);
  const nonceView = new DataView(nonce.buffer, nonce.byteOffset, nonce.byteLength);
  const state = new Uint32Array([
    0x61707865,
    0x3320646e,
    0x79622d32,
    0x6b206574,
    keyView.getUint32(0, true),
    keyView.getUint32(4, true),
    keyView.getUint32(8, true),
    keyView.getUint32(12, true),
    keyView.getUint32(16, true),
    keyView.getUint32(20, true),
    keyView.getUint32(24, true),
    keyView.getUint32(28, true),
    counter >>> 0,
    nonceView.getUint32(0, true),
    nonceView.getUint32(4, true),
    nonceView.getUint32(8, true),
  ]);

  const work = new Uint32Array(state);
  for (let i = 0; i < 10; i++) {
    quarterRound(work, 0, 4, 8, 12);
    quarterRound(work, 1, 5, 9, 13);
    quarterRound(work, 2, 6, 10, 14);
    quarterRound(work, 3, 7, 11, 15);
    quarterRound(work, 0, 5, 10, 15);
    quarterRound(work, 1, 6, 11, 12);
    quarterRound(work, 2, 7, 8, 13);
    quarterRound(work, 3, 4, 9, 14);
  }

  const out = new Uint8Array(64);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 16; i++) {
    outView.setUint32(i * 4, (work[i] + state[i]) >>> 0, true);
  }
  return out;
}

export function chacha20Xor(
  key: Uint8Array,
  nonce: Uint8Array,
  initialCounter: number,
  input: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(input.length);
  const totalBlocks = Math.ceil(input.length / 64);
  for (let j = 0; j < totalBlocks; j++) {
    const keyStream = chacha20Block(key, (initialCounter + j) >>> 0, nonce);
    const start = j * 64;
    const end = Math.min(start + 64, input.length);
    for (let i = start; i < end; i++) {
      out[i] = input[i] ^ keyStream[i - start];
    }
  }
  return out;
}

function buildMacInput(salt: Uint8Array, nonce: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  const header = textEncoder.encode(`${ENVELOPE_FORMAT}|`);
  const out = new Uint8Array(header.length + salt.length + nonce.length + ciphertext.length);
  let offset = 0;
  out.set(header, offset);
  offset += header.length;
  out.set(salt, offset);
  offset += salt.length;
  out.set(nonce, offset);
  offset += nonce.length;
  out.set(ciphertext, offset);
  return out;
}

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function isEncryptedBackupPayload(rawJson: string): boolean {
  try {
    const parsed = JSON.parse(rawJson);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      parsed.format === ENVELOPE_FORMAT &&
      typeof parsed.ciphertext === 'string'
    );
  } catch {
    return false;
  }
}

export function encryptBackupJson(
  plaintextJson: string,
  password: string,
  options?: {
    iterations?: number;
    saltOverride?: Uint8Array;
    nonceOverride?: Uint8Array;
  },
): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error('Hasło musi mieć co najmniej 6 znaków.');
  }
  const iterations = options?.iterations ?? DEFAULT_ITERATIONS;
  if (iterations < 1000) {
    throw new Error('Nieprawidłowa liczba iteracji szyfrowania.');
  }

  const salt = options?.saltOverride ?? randomBytes(SALT_LENGTH);
  const nonce = options?.nonceOverride ?? randomBytes(NONCE_LENGTH);
  if (salt.length !== SALT_LENGTH || nonce.length !== NONCE_LENGTH) {
    throw new Error('Nieprawidłowe parametry szyfrowania.');
  }

  const passwordBytes = textEncoder.encode(password);
  const derived = pbkdf2HmacSha256(passwordBytes, salt, iterations, 64);
  const encKey = derived.subarray(0, 32);
  const macKey = derived.subarray(32, 64);

  const plaintextBytes = textEncoder.encode(plaintextJson);
  const ciphertext = chacha20Xor(encKey, nonce, 1, plaintextBytes);
  const mac = hmacSha256(macKey, buildMacInput(salt, nonce, ciphertext));

  const envelope: EncryptedBackupEnvelope = {
    format: ENVELOPE_FORMAT,
    kdf: KDF_NAME,
    cipher: CIPHER_NAME,
    iterations,
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
    mac: bytesToBase64(mac),
  };

  return JSON.stringify(envelope, null, 2);
}

export function decryptBackupJson(envelopeJson: string, password: string): string {
  if (!password) {
    throw new Error('Wpisz hasło, aby odszyfrować kopię.');
  }

  let parsed: Partial<EncryptedBackupEnvelope>;
  try {
    parsed = JSON.parse(envelopeJson);
  } catch {
    throw new Error('Plik kopii jest uszkodzony lub ma nieprawidłowy format.');
  }

  if (parsed?.format !== ENVELOPE_FORMAT) {
    throw new Error('Nieobsługiwany format zaszyfrowanej kopii.');
  }

  if (
    typeof parsed.iterations !== 'number' ||
    !Number.isInteger(parsed.iterations) ||
    parsed.iterations < 1000 ||
    parsed.iterations > 1000000 ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.nonce !== 'string' ||
    typeof parsed.ciphertext !== 'string' ||
    typeof parsed.mac !== 'string'
  ) {
    throw new Error('Brakuje wymaganych pól w zaszyfrowanej kopii.');
  }

  let salt: Uint8Array;
  let nonce: Uint8Array;
  let ciphertext: Uint8Array;
  let expectedMac: Uint8Array;
  try {
    salt = base64ToBytes(parsed.salt);
    nonce = base64ToBytes(parsed.nonce);
    ciphertext = base64ToBytes(parsed.ciphertext);
    expectedMac = base64ToBytes(parsed.mac);
  } catch {
    throw new Error('Dane w zaszyfrowanej kopii są uszkodzone.');
  }

  if (salt.length !== SALT_LENGTH || nonce.length !== NONCE_LENGTH || expectedMac.length !== 32) {
    throw new Error('Parametry zaszyfrowanej kopii są nieprawidłowe.');
  }

  const passwordBytes = textEncoder.encode(password);
  const derived = pbkdf2HmacSha256(passwordBytes, salt, parsed.iterations, 64);
  const encKey = derived.subarray(0, 32);
  const macKey = derived.subarray(32, 64);

  const actualMac = hmacSha256(macKey, buildMacInput(salt, nonce, ciphertext));
  if (!constantTimeEquals(actualMac, expectedMac)) {
    throw new Error('Nieprawidłowe hasło lub uszkodzony plik kopii.');
  }

  const plaintextBytes = chacha20Xor(encKey, nonce, 1, ciphertext);
  try {
    return textDecoder.decode(plaintextBytes);
  } catch {
    throw new Error('Nie udało się odczytać odszyfrowanej treści kopii.');
  }
}
