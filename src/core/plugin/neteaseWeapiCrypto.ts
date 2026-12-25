/**
 * 网易云音乐 weapi 加密（纯 TypeScript，零外部依赖，兼容 React Native Hermes / Node / Web）：
 * - 双层 AES-128-CBC (IV = "0102030405060708", PKCS7 padding)
 * - 无填充 RSA-1024 公钥加密 (BigInt 模幂)
 */

const PRESET_KEY = '0CoJUm6Qyw8W8jud';
const EAPI_KEY = 'e82ckenh8dichen8';
const IV_STR = '0102030405060708';

// 网易云官方固定 RSA-1024 公钥模数 (e = 0x10001)
const RSA_MODULUS_HEX =
  '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725' +
  '152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312' +
  'ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424' +
  'd813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';

const RSA_MODULUS = BigInt('0x' + RSA_MODULUS_HEX);
const RSA_EXPONENT = BigInt(0x10001);

const SBOX = new Uint8Array([
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
]);

const RCON = new Uint8Array([0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]);

function utf8Bytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let buf = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    buf +=
      BASE64_ALPHABET[(triplet >> 18) & 63] +
      BASE64_ALPHABET[(triplet >> 12) & 63] +
      (i + 1 < bytes.length ? BASE64_ALPHABET[(triplet >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? BASE64_ALPHABET[triplet & 63] : '=');
    if (buf.length >= 2048) {
      chunks.push(buf);
      buf = '';
    }
  }
  if (buf) chunks.push(buf);
  return chunks.join('');
}

function expandKey128(key: Uint8Array): Uint8Array {
  const w = new Uint8Array(176);
  w.set(key.subarray(0, 16), 0);
  for (let i = 16; i < 176; i += 4) {
    let t0 = w[i - 4];
    let t1 = w[i - 3];
    let t2 = w[i - 2];
    let t3 = w[i - 1];
    if (i % 16 === 0) {
      const tmp = t0;
      t0 = SBOX[t1] ^ RCON[i / 16 - 1];
      t1 = SBOX[t2];
      t2 = SBOX[t3];
      t3 = SBOX[tmp];
    }
    w[i] = w[i - 16] ^ t0;
    w[i + 1] = w[i - 15] ^ t1;
    w[i + 2] = w[i - 14] ^ t2;
    w[i + 3] = w[i - 13] ^ t3;
  }
  return w;
}

function xtime(a: number): number {
  return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
}

const PRESET_RK = expandKey128(utf8Bytes(PRESET_KEY));
const IV_BYTES = utf8Bytes(IV_STR);
const AES_SCRATCH = new Uint8Array(16);

function encryptAes128BlockInPlace(s: Uint8Array, rk: Uint8Array): void {
  for (let i = 0; i < 16; i += 1) s[i] ^= rk[i];

  for (let round = 1; round <= 10; round += 1) {
    for (let i = 0; i < 16; i += 1) s[i] = SBOX[s[i]];

    let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t;
    t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;

    if (round < 10) {
      for (let c = 0; c < 4; c += 1) {
        const i = c * 4;
        const a0 = s[i];
        const a1 = s[i + 1];
        const a2 = s[i + 2];
        const a3 = s[i + 3];
        const u = a0 ^ a1 ^ a2 ^ a3;
        s[i] ^= u ^ xtime(a0 ^ a1);
        s[i + 1] ^= u ^ xtime(a1 ^ a2);
        s[i + 2] ^= u ^ xtime(a2 ^ a3);
        s[i + 3] ^= u ^ xtime(a3 ^ a0);
      }
    }

    const base = round * 16;
    for (let i = 0; i < 16; i += 1) s[i] ^= rk[base + i];
  }
}

function encryptAes128Block(block: Uint8Array, rk: Uint8Array): Uint8Array {
  const s = new Uint8Array(block);
  encryptAes128BlockInPlace(s, rk);
  return s;
}

export function aes128CbcEncryptBase64(plainText: string, keyStr: string): string {
  const raw = utf8Bytes(plainText);
  const padLen = 16 - (raw.length % 16);
  const padded = new Uint8Array(raw.length + padLen);
  padded.set(raw, 0);
  padded.fill(padLen, raw.length);

  const rk = keyStr === PRESET_KEY ? PRESET_RK : expandKey128(utf8Bytes(keyStr));
  let prevOffset = -1;
  const out = new Uint8Array(padded.length);

  for (let offset = 0; offset < padded.length; offset += 16) {
    if (prevOffset < 0) {
      for (let i = 0; i < 16; i += 1) {
        AES_SCRATCH[i] = padded[offset + i] ^ IV_BYTES[i];
      }
    } else {
      for (let i = 0; i < 16; i += 1) {
        AES_SCRATCH[i] = padded[offset + i] ^ out[prevOffset + i];
      }
    }
    encryptAes128BlockInPlace(AES_SCRATCH, rk);
    out.set(AES_SCRATCH, offset);
    prevOffset = offset;
  }

  return bytesToBase64(out);
}

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = BigInt(1);
  let b = base % mod;
  let e = exp;
  while (e > BigInt(0)) {
    if ((e & BigInt(1)) === BigInt(1)) {
      result = (result * b) % mod;
    }
    e >>= BigInt(1);
    b = (b * b) % mod;
  }
  return result;
}

export function rsaEncryptNoPaddingHex(reversedSecKey: string): string {
  const bytes = utf8Bytes(reversedSecKey);
  if (bytes.length === 0) return ''.padStart(256, '0');
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  const m = BigInt('0x' + hex);
  const c = modPow(m, RSA_EXPONENT, RSA_MODULUS);
  return c.toString(16).padStart(256, '0');
}

function randomSecKey16(): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 16; i += 1) {
    out += chars[Math.floor(Math.random() * 16)];
  }
  return out;
}

export function encryptNeteaseWeapi(
  payload: Record<string, unknown>,
  fixedSecKey?: string
): { params: string; encSecKey: string } {
  const secKey = fixedSecKey && fixedSecKey.length === 16 ? fixedSecKey : randomSecKey16();
  const text = JSON.stringify(payload);
  const firstPass = aes128CbcEncryptBase64(text, PRESET_KEY);
  const params = aes128CbcEncryptBase64(firstPass, secKey);
  const reversed = secKey.split('').reverse().join('');
  const encSecKey = rsaEncryptNoPaddingHex(reversed);
  return { params, encSecKey };
}

// ==================== 纯 TS MD5 + AES-128-ECB (网易云官方 PC 客户端 EAPI) ====================

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i += 1) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

export function md5Hex(input: string): string {
  const msg = utf8Bytes(input);
  const bitLen = msg.length * 8;
  const padLen = ((56 - ((msg.length + 1) % 64)) + 64) % 64;
  const totalLen = msg.length + 1 + padLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(msg, 0);
  buf[msg.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(totalLen - 8, bitLen >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + MD5_K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rot = MD5_S[i];
      B = (B + (((F << rot) | (F >>> (32 - rot))) >>> 0)) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const outBytes = new Uint8Array(16);
  const outView = new DataView(outBytes.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  let hex = '';
  for (let i = 0; i < 16; i += 1) {
    hex += outBytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function aes128EcbEncryptHexUpper(plainText: string, keyStr: string): string {
  const raw = utf8Bytes(plainText);
  const padLen = 16 - (raw.length % 16);
  const padded = new Uint8Array(raw.length + padLen);
  padded.set(raw, 0);
  padded.fill(padLen, raw.length);

  const rk = expandKey128(utf8Bytes(keyStr));
  let hex = '';
  for (let offset = 0; offset < padded.length; offset += 16) {
    const enc = encryptAes128Block(padded.subarray(offset, offset + 16), rk);
    for (let i = 0; i < 16; i += 1) {
      hex += enc[i].toString(16).padStart(2, '0');
    }
  }
  return hex.toUpperCase();
}

/**
 * 网易云官方 PC 客户端 EAPI 请求参数加密：
 * @param apiPath 形如 `/api/login/qrcode/unikey`
 * @param payload 请求 JSON（含序列化后的 `header` 字段）
 */
export function encryptNeteaseEapi(
  apiPath: string,
  payload: Record<string, unknown>
): string {
  const text = JSON.stringify(payload);
  const message = `nobody${apiPath}use${text}md5forencrypt`;
  const digest = md5Hex(message);
  const data = `${apiPath}-36cd479b6b5-${text}-36cd479b6b5-${digest}`;
  return aes128EcbEncryptHexUpper(data, EAPI_KEY);
}
