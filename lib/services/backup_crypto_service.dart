import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

class BackupCryptoException implements Exception {
  final String message;
  const BackupCryptoException(this.message);

  @override
  String toString() => message;
}

/// Pure-Dart password-based backup encryption interoperable with Web TypeScript.
/// Uses RFC 2898 PBKDF2-HMAC-SHA256 + RFC 8439 ChaCha20 + HMAC-SHA256 (Encrypt-then-MAC).
/// Zero external package dependencies.
class BackupCryptoService {
  static const String envelopeFormat = 'medplaner-encrypted-v1';
  static const String kdfName = 'PBKDF2-HMAC-SHA256';
  static const String cipherName = 'ChaCha20-HMAC-SHA256';
  static const int defaultIterations = 60000;
  static const int saltLength = 16;
  static const int nonceLength = 12;
  static const int minPasswordLength = 6;

  static final List<int> _sha256K = <int>[
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  static bool isEncryptedBackupPayload(String rawJson) {
    try {
      final decoded = jsonDecode(rawJson);
      if (decoded is Map<String, dynamic>) {
        return decoded['format'] == envelopeFormat && decoded['ciphertext'] is String;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  static String encryptBackupJson(
    String plaintextJson,
    String password, {
    int iterations = defaultIterations,
    Uint8List? saltOverride,
    Uint8List? nonceOverride,
  }) {
    if (password.length < minPasswordLength) {
      throw const BackupCryptoException('Hasło musi mieć co najmniej 6 znaków.');
    }
    if (iterations < 1000) {
      throw const BackupCryptoException('Nieprawidłowa liczba iteracji szyfrowania.');
    }

    final salt = saltOverride ?? _randomBytes(saltLength);
    final nonce = nonceOverride ?? _randomBytes(nonceLength);
    if (salt.length != saltLength || nonce.length != nonceLength) {
      throw const BackupCryptoException('Nieprawidłowe parametry szyfrowania.');
    }

    final passwordBytes = Uint8List.fromList(utf8.encode(password));
    final derived = pbkdf2HmacSha256(passwordBytes, salt, iterations, 64);
    final encKey = Uint8List.sublistView(derived, 0, 32);
    final macKey = Uint8List.sublistView(derived, 32, 64);

    final plaintextBytes = Uint8List.fromList(utf8.encode(plaintextJson));
    final ciphertext = chacha20Xor(encKey, nonce, 1, plaintextBytes);

    final macInput = _buildMacInput(salt, nonce, ciphertext);
    final mac = hmacSha256(macKey, macInput);

    final envelope = <String, dynamic>{
      'format': envelopeFormat,
      'kdf': kdfName,
      'cipher': cipherName,
      'iterations': iterations,
      'salt': base64Encode(salt),
      'nonce': base64Encode(nonce),
      'ciphertext': base64Encode(ciphertext),
      'mac': base64Encode(mac),
    };
    return const JsonEncoder.withIndent('  ').convert(envelope);
  }

  static String decryptBackupJson(String envelopeJson, String password) {
    if (password.isEmpty) {
      throw const BackupCryptoException('Wpisz hasło, aby odszyfrować kopię.');
    }

    dynamic decoded;
    try {
      decoded = jsonDecode(envelopeJson);
    } catch (_) {
      throw const BackupCryptoException('Plik kopii jest uszkodzony lub ma nieprawidłowy format.');
    }

    if (decoded is! Map<String, dynamic> || decoded['format'] != envelopeFormat) {
      throw const BackupCryptoException('Nieobsługiwany format zaszyfrowanej kopii.');
    }

    final iterationsVal = decoded['iterations'];
    final saltStr = decoded['salt'];
    final nonceStr = decoded['nonce'];
    final cipherStr = decoded['ciphertext'];
    final macStr = decoded['mac'];

    if (iterationsVal is! int ||
        iterationsVal < 1000 ||
        iterationsVal > 1000000 ||
        saltStr is! String ||
        nonceStr is! String ||
        cipherStr is! String ||
        macStr is! String) {
      throw const BackupCryptoException('Brakuje wymaganych pól w zaszyfrowanej kopii.');
    }

    Uint8List salt;
    Uint8List nonce;
    Uint8List ciphertext;
    Uint8List expectedMac;
    try {
      salt = Uint8List.fromList(base64Decode(saltStr));
      nonce = Uint8List.fromList(base64Decode(nonceStr));
      ciphertext = Uint8List.fromList(base64Decode(cipherStr));
      expectedMac = Uint8List.fromList(base64Decode(macStr));
    } catch (_) {
      throw const BackupCryptoException('Dane w zaszyfrowanej kopii są uszkodzone.');
    }

    if (salt.length != saltLength || nonce.length != nonceLength || expectedMac.length != 32) {
      throw const BackupCryptoException('Parametry zaszyfrowanej kopii są nieprawidłowe.');
    }

    final passwordBytes = Uint8List.fromList(utf8.encode(password));
    final derived = pbkdf2HmacSha256(passwordBytes, salt, iterationsVal, 64);
    final encKey = Uint8List.sublistView(derived, 0, 32);
    final macKey = Uint8List.sublistView(derived, 32, 64);

    final actualMac = hmacSha256(macKey, _buildMacInput(salt, nonce, ciphertext));
    if (!_constantTimeEquals(actualMac, expectedMac)) {
      throw const BackupCryptoException('Nieprawidłowe hasło lub uszkodzony plik kopii.');
    }

    final plaintextBytes = chacha20Xor(encKey, nonce, 1, ciphertext);
    try {
      return utf8.decode(plaintextBytes);
    } catch (_) {
      throw const BackupCryptoException('Nie udało się odczytać odszyfrowanej treści kopii.');
    }
  }

  static Uint8List _randomBytes(int length) {
    final rng = Random.secure();
    final out = Uint8List(length);
    for (int i = 0; i < length; i++) {
      out[i] = rng.nextInt(256);
    }
    return out;
  }

  static Uint8List _buildMacInput(Uint8List salt, Uint8List nonce, Uint8List ciphertext) {
    final header = utf8.encode('$envelopeFormat|');
    final out = Uint8List(header.length + salt.length + nonce.length + ciphertext.length);
    int offset = 0;
    out.setAll(offset, header);
    offset += header.length;
    out.setAll(offset, salt);
    offset += salt.length;
    out.setAll(offset, nonce);
    offset += nonce.length;
    out.setAll(offset, ciphertext);
    return out;
  }

  static bool _constantTimeEquals(Uint8List a, Uint8List b) {
    if (a.length != b.length) return false;
    int diff = 0;
    for (int i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff == 0;
  }

  static int _rotr32(int x, int n) {
    final v = x & 0xffffffff;
    return ((v >> n) | ((v << (32 - n)) & 0xffffffff)) & 0xffffffff;
  }

  static int _rotl32(int x, int n) {
    final v = x & 0xffffffff;
    return (((v << n) & 0xffffffff) | (v >> (32 - n))) & 0xffffffff;
  }

  static Uint8List sha256(Uint8List data) {
    int h0 = 0x6a09e667;
    int h1 = 0xbb67ae85;
    int h2 = 0x3c6ef372;
    int h3 = 0xa54ff53a;
    int h4 = 0x510e527f;
    int h5 = 0x9b05688c;
    int h6 = 0x1f83d9ab;
    int h7 = 0x5be0cd19;

    final bitLen = data.length * 8;
    final padLen = ((56 - ((data.length + 1) % 64)) + 64) % 64;
    final totalLen = data.length + 1 + padLen + 8;
    final padded = Uint8List(totalLen);
    padded.setAll(0, data);
    padded[data.length] = 0x80;

    final lenHigh = (bitLen ~/ 0x100000000) & 0xffffffff;
    final lenLow = bitLen & 0xffffffff;
    final bd = ByteData.sublistView(padded);
    bd.setUint32(totalLen - 8, lenHigh, Endian.big);
    bd.setUint32(totalLen - 4, lenLow, Endian.big);

    final w = List<int>.filled(64, 0);
    for (int offset = 0; offset < totalLen; offset += 64) {
      for (int i = 0; i < 16; i++) {
        w[i] = bd.getUint32(offset + i * 4, Endian.big);
      }
      for (int i = 16; i < 64; i++) {
        final s0 = _rotr32(w[i - 15], 7) ^ _rotr32(w[i - 15], 18) ^ ((w[i - 15] & 0xffffffff) >> 3);
        final s1 = _rotr32(w[i - 2], 17) ^ _rotr32(w[i - 2], 19) ^ ((w[i - 2] & 0xffffffff) >> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & 0xffffffff;
      }

      int a = h0;
      int b = h1;
      int c = h2;
      int d = h3;
      int e = h4;
      int f = h5;
      int g = h6;
      int h = h7;

      for (int i = 0; i < 64; i++) {
        final s1 = _rotr32(e, 6) ^ _rotr32(e, 11) ^ _rotr32(e, 25);
        final ch = (e & f) ^ ((~e & 0xffffffff) & g);
        final temp1 = (h + s1 + ch + _sha256K[i] + w[i]) & 0xffffffff;
        final s0 = _rotr32(a, 2) ^ _rotr32(a, 13) ^ _rotr32(a, 22);
        final maj = (a & b) ^ (a & c) ^ (b & c);
        final temp2 = (s0 + maj) & 0xffffffff;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) & 0xffffffff;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) & 0xffffffff;
      }

      h0 = (h0 + a) & 0xffffffff;
      h1 = (h1 + b) & 0xffffffff;
      h2 = (h2 + c) & 0xffffffff;
      h3 = (h3 + d) & 0xffffffff;
      h4 = (h4 + e) & 0xffffffff;
      h5 = (h5 + f) & 0xffffffff;
      h6 = (h6 + g) & 0xffffffff;
      h7 = (h7 + h) & 0xffffffff;
    }

    final out = Uint8List(32);
    final outBd = ByteData.sublistView(out);
    outBd.setUint32(0, h0, Endian.big);
    outBd.setUint32(4, h1, Endian.big);
    outBd.setUint32(8, h2, Endian.big);
    outBd.setUint32(12, h3, Endian.big);
    outBd.setUint32(16, h4, Endian.big);
    outBd.setUint32(20, h5, Endian.big);
    outBd.setUint32(24, h6, Endian.big);
    outBd.setUint32(28, h7, Endian.big);
    return out;
  }

  static Uint8List hmacSha256(Uint8List key, Uint8List message) {
    const int blockSize = 64;
    final keyBlock = Uint8List(blockSize);
    if (key.length > blockSize) {
      final hashed = sha256(key);
      keyBlock.setAll(0, hashed);
    } else {
      keyBlock.setAll(0, key);
    }

    final inner = Uint8List(blockSize + message.length);
    for (int i = 0; i < blockSize; i++) {
      inner[i] = keyBlock[i] ^ 0x36;
    }
    inner.setAll(blockSize, message);
    final innerHash = sha256(inner);

    final outer = Uint8List(blockSize + 32);
    for (int i = 0; i < blockSize; i++) {
      outer[i] = keyBlock[i] ^ 0x5c;
    }
    outer.setAll(blockSize, innerHash);
    return sha256(outer);
  }

  static Uint8List pbkdf2HmacSha256(
    Uint8List password,
    Uint8List salt,
    int iterations,
    int dkLen,
  ) {
    const int hLen = 32;
    final int blocks = (dkLen + hLen - 1) ~/ hLen;
    final out = Uint8List(blocks * hLen);

    for (int blockIndex = 1; blockIndex <= blocks; blockIndex++) {
      final blockInput = Uint8List(salt.length + 4);
      blockInput.setAll(0, salt);
      blockInput[salt.length] = (blockIndex >> 24) & 0xff;
      blockInput[salt.length + 1] = (blockIndex >> 16) & 0xff;
      blockInput[salt.length + 2] = (blockIndex >> 8) & 0xff;
      blockInput[salt.length + 3] = blockIndex & 0xff;

      Uint8List u = hmacSha256(password, blockInput);
      final t = Uint8List.fromList(u);

      for (int iter = 1; iter < iterations; iter++) {
        u = hmacSha256(password, u);
        for (int j = 0; j < hLen; j++) {
          t[j] ^= u[j];
        }
      }

      out.setAll((blockIndex - 1) * hLen, t);
    }

    return Uint8List.sublistView(out, 0, dkLen);
  }

  static void _quarterRound(List<int> s, int a, int b, int c, int d) {
    s[a] = (s[a] + s[b]) & 0xffffffff;
    s[d] = _rotl32(s[d] ^ s[a], 16);
    s[c] = (s[c] + s[d]) & 0xffffffff;
    s[b] = _rotl32(s[b] ^ s[c], 12);
    s[a] = (s[a] + s[b]) & 0xffffffff;
    s[d] = _rotl32(s[d] ^ s[a], 8);
    s[c] = (s[c] + s[d]) & 0xffffffff;
    s[b] = _rotl32(s[b] ^ s[c], 7);
  }

  static Uint8List _chacha20Block(Uint8List key, int counter, Uint8List nonce) {
    final keyBd = ByteData.sublistView(key);
    final nonceBd = ByteData.sublistView(nonce);
    final state = <int>[
      0x61707865, 0x3320646e, 0x79622d32, 0x6b206574,
      keyBd.getUint32(0, Endian.little),
      keyBd.getUint32(4, Endian.little),
      keyBd.getUint32(8, Endian.little),
      keyBd.getUint32(12, Endian.little),
      keyBd.getUint32(16, Endian.little),
      keyBd.getUint32(20, Endian.little),
      keyBd.getUint32(24, Endian.little),
      keyBd.getUint32(28, Endian.little),
      counter & 0xffffffff,
      nonceBd.getUint32(0, Endian.little),
      nonceBd.getUint32(4, Endian.little),
      nonceBd.getUint32(8, Endian.little),
    ];

    final work = List<int>.from(state);
    for (int i = 0; i < 10; i++) {
      _quarterRound(work, 0, 4, 8, 12);
      _quarterRound(work, 1, 5, 9, 13);
      _quarterRound(work, 2, 6, 10, 14);
      _quarterRound(work, 3, 7, 11, 15);
      _quarterRound(work, 0, 5, 10, 15);
      _quarterRound(work, 1, 6, 11, 12);
      _quarterRound(work, 2, 7, 8, 13);
      _quarterRound(work, 3, 4, 9, 14);
    }

    final out = Uint8List(64);
    final outBd = ByteData.sublistView(out);
    for (int i = 0; i < 16; i++) {
      outBd.setUint32(i * 4, (work[i] + state[i]) & 0xffffffff, Endian.little);
    }
    return out;
  }

  static Uint8List chacha20Xor(
    Uint8List key,
    Uint8List nonce,
    int initialCounter,
    Uint8List input,
  ) {
    final out = Uint8List(input.length);
    final totalBlocks = (input.length + 63) ~/ 64;
    for (int j = 0; j < totalBlocks; j++) {
      final keyStream = _chacha20Block(key, (initialCounter + j) & 0xffffffff, nonce);
      final start = j * 64;
      final end = (start + 64 < input.length) ? start + 64 : input.length;
      for (int i = start; i < end; i++) {
        out[i] = input[i] ^ keyStream[i - start];
      }
    }
    return out;
  }
}
