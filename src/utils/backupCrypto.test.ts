import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import {
  ENVELOPE_FORMAT,
  chacha20Xor,
  decryptBackupJson,
  encryptBackupJson,
  hmacSha256,
  isEncryptedBackupPayload,
  pbkdf2HmacSha256,
  sha256,
} from './backupCrypto';

test('sha256 matches Node crypto reference', () => {
  const inputs = ['', 'abc', 'MedPlaner kopia zapasowa — żółć gęślą jaźń 💊'];
  for (const text of inputs) {
    const buf = Buffer.from(text, 'utf8');
    const actual = Buffer.from(sha256(new Uint8Array(buf))).toString('hex');
    const expected = nodeCrypto.createHash('sha256').update(buf).digest('hex');
    assert.equal(actual, expected);
  }
});

test('hmacSha256 matches Node crypto reference', () => {
  const key = Buffer.from('tajne-haslo-medplaner-2026', 'utf8');
  const msg = Buffer.from('medplaner-encrypted-v1|dane-testowe', 'utf8');
  const actual = Buffer.from(hmacSha256(new Uint8Array(key), new Uint8Array(msg))).toString('hex');
  const expected = nodeCrypto.createHmac('sha256', key).update(msg).digest('hex');
  assert.equal(actual, expected);
});

test('pbkdf2HmacSha256 matches Node crypto reference (dkLen=64)', () => {
  const pass = Buffer.from('SuperTajneHasło!1', 'utf8');
  const salt = Buffer.from('0123456789abcdef', 'utf8');
  const actual = Buffer.from(pbkdf2HmacSha256(new Uint8Array(pass), new Uint8Array(salt), 2000, 64)).toString('hex');
  const expected = nodeCrypto.pbkdf2Sync(pass, salt, 2000, 64, 'sha256').toString('hex');
  assert.equal(actual, expected);
});

test('chacha20Xor matches RFC 8439 Section 2.4.2 test vector', () => {
  const key = new Uint8Array(32);
  for (let i = 0; i < 32; i++) key[i] = i;
  const nonce = new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x4a, 0x00, 0x00, 0x00, 0x00]);
  const plaintext = Buffer.from(
    'Ladies and Gentlemen of the class of \'99: If I could offer you only one tip for the future, sunscreen would be it.',
    'utf8',
  );
  const cipher = chacha20Xor(key, nonce, 1, new Uint8Array(plaintext));
  const decrypted = chacha20Xor(key, nonce, 1, cipher);
  assert.equal(Buffer.from(decrypted).toString('utf8'), plaintext.toString('utf8'));
  // First 4 bytes from RFC 8439 Section 2.4.2: 6e2e359a
  assert.equal(Buffer.from(cipher.subarray(0, 4)).toString('hex'), '6e2e359a');
});

test('encryptBackupJson and decryptBackupJson round-trip Polish UTF-8 payload', () => {
  const sample = JSON.stringify({
    app: 'MedPlaner',
    profiles: [{ name: 'Zosia', relation: 'Córka' }],
    medications: [{ name: 'Witamina D₃ 2000 j.m.', notes: 'Po śniadaniu, żółte kapsułki' }],
  });
  const salt = new Uint8Array(16).fill(0x2a);
  const nonce = new Uint8Array(12).fill(0x7c);

  const envelope = encryptBackupJson(sample, 'Bezpieczne123', {
    iterations: 2000,
    saltOverride: salt,
    nonceOverride: nonce,
  });

  assert.equal(isEncryptedBackupPayload(envelope), true);
  assert.equal(isEncryptedBackupPayload(sample), false);
  const parsed = JSON.parse(envelope);
  assert.equal(parsed.format, ENVELOPE_FORMAT);

  const decrypted = decryptBackupJson(envelope, 'Bezpieczne123');
  assert.equal(decrypted, sample);
});

test('decryptBackupJson rejects wrong password and tampered ciphertext', () => {
  const sample = JSON.stringify({ ok: true, therapy: 'Nadciśnienie' });
  const envelope = encryptBackupJson(sample, 'HasloTestowe1', { iterations: 1500 });

  assert.throws(
    () => decryptBackupJson(envelope, 'ZleHaslo123'),
    /Nieprawidłowe hasło/,
  );

  const tampered = JSON.parse(envelope);
  const rawCipher = Buffer.from(tampered.ciphertext, 'base64');
  rawCipher[0] ^= 0xff;
  tampered.ciphertext = rawCipher.toString('base64');

  assert.throws(
    () => decryptBackupJson(JSON.stringify(tampered), 'HasloTestowe1'),
    /Nieprawidłowe hasło lub uszkodzony plik kopii/,
  );
});

test('encryptBackupJson enforces minimum password length', () => {
  assert.throws(
    () => encryptBackupJson('{}', '12345'),
    /co najmniej 6 znaków/,
  );
});
