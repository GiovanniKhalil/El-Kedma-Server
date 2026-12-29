/**
 * Cryptographic & Username Validation Utilities for Church Sunday School System
 * - SHA-256 Password Encryption with Salt
 * - Strict Username format & uniqueness validation
 */

const PASSWORD_SALT = 'st_john_church_el_mearag_2026';

/**
 * Pure JS fallback SHA-256 implementation to guarantee encryption
 * even in environments where window.crypto.subtle is restricted (e.g. non-HTTPS iframes).
 */
function sha256Fallback(ascii: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let i: number, j: number;
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  let hash: number[] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];

  const k: number[] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; hash.length < 8; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash.push((mathPow(candidate, 0.5) * maxWord) | 0);
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] = (words[i >> 2] || 0) | (j << (((3 - i) % 4) * 8));
  }
  words.push((asciiBitLength / maxWord) | 0);
  words.push(asciiBitLength);

  for (j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);

    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15],
        w2 = w[i - 2];

      const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
      const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);

      const temp1 =
        hash[7] +
        (rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)) +
        ch +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] + s0 + w[i - 7] + s1) | 0);
      const temp2 =
        (rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)) + maj;

      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }

    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (let b = 3; b >= 0; b--) {
      const byte = (hash[i] >> (8 * b)) & 255;
      result += (byte < 16 ? '0' : '') + byte.toString(16);
    }
  }
  return result;
}

function generateRandomSaltHex(byteLength = 16): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure cryptographic random generator (crypto.getRandomValues) is unavailable.');
  }
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeSha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(input);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // fallback if subtle crypto fails (e.g. non-secure context)
    }
  }
  return sha256Fallback(input);
}

/**
 * Synchronous version of hashPassword using the internal fallback engine.
 * Useful for state initializers and instant conversions.
 * Uses a per-user random salt (`sha256$<salt>$<hex>`).
 */
export function hashPasswordSync(plainPassword: string): string {
  if (isPasswordEncrypted(plainPassword)) return plainPassword;
  const salt = generateRandomSaltHex(16);
  const salted = `${plainPassword}:${salt}`;
  return `sha256$${salt}$${sha256Fallback(salted)}`;
}

/**
 * Hashes a plaintext password using SHA-256 with a unique per-user random salt.
 * Output format: `sha256$<salt_hex>$<hex_digest>`
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  if (isPasswordEncrypted(plainPassword)) return plainPassword;
  const salt = generateRandomSaltHex(16);
  const salted = `${plainPassword}:${salt}`;
  const hex = await computeSha256Hex(salted);
  return `sha256$${salt}$${hex}`;
}

/**
 * Checks whether a given string is already hashed (new per-user salted or legacy salted/raw SHA-256).
 */
export function isPasswordEncrypted(value?: string): boolean {
  if (!value) return false;
  if (/^sha256\$[0-9a-f]{16,64}\$[0-9a-f]{64}$/i.test(value)) return true;
  return value.startsWith('sha256:') || (value.length === 64 && /^[0-9a-f]{64}$/i.test(value));
}

/**
 * Checks whether a stored hash uses a legacy format that should be upgraded on next successful login.
 */
export function isLegacyPasswordFormat(value?: string): boolean {
  if (!value) return false;
  return !/^sha256\$[0-9a-f]{16,64}\$[0-9a-f]{64}$/i.test(value);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifies an entered plain password against a stored password hash.
 * Supports:
 * 1. New per-user salted format: `sha256$<salt>$<hex>`
 * 2. Legacy static-salted format: `sha256:<hex>` or raw 64-char hex (for zero-lockout compatibility)
 * 3. Legacy plaintext fallback (logs warning; callers upgrade on successful login)
 */
export async function verifyPassword(inputPlainPass: string, storedHashOrPlain?: string): Promise<boolean> {
  if (!storedHashOrPlain || !inputPlainPass) return false;

  // 1. New per-user salted format: sha256$<salt>$<hex>
  if (storedHashOrPlain.startsWith('sha256$')) {
    const parts = storedHashOrPlain.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !/^[0-9a-f]{64}$/i.test(expectedHex)) return false;
    const actualHex = await computeSha256Hex(`${inputPlainPass}:${salt}`);
    return constantTimeEquals(actualHex.toLowerCase(), expectedHex.toLowerCase());
  }

  // 2. Legacy static-salted SHA-256 format (`sha256:<hex>` or raw 64-char hex)
  if (isPasswordEncrypted(storedHashOrPlain)) {
    const actualHex = await computeSha256Hex(`${inputPlainPass}:${PASSWORD_SALT}`);
    const expectedHex = storedHashOrPlain.startsWith('sha256:')
      ? storedHashOrPlain.slice('sha256:'.length)
      : storedHashOrPlain;
    return constantTimeEquals(actualHex.toLowerCase(), expectedHex.toLowerCase());
  }

  // 3. Fallback comparison for legacy unhashed value (callers upgrade immediately on login)
  console.warn('Legacy unhashed password record encountered; it will be upgraded to salted hash on login.');
  return constantTimeEquals(storedHashOrPlain, inputPlainPass);
}

/**
 * Validates a servant's username strictly per user requirements:
 * 1. Must NOT contain any spaces.
 * 2. ONLY lowercase letters (a-z), uppercase letters (A-Z), dot (.), and underscore (_).
 * 3. Length must be between 3 and 30 characters.
 * 4. Must be UNIQUE (distinct from all other users in the system).
 */
export function validateUsername(
  username: string,
  existingUsers: { username: string; id?: string }[],
  currentUserId?: string
): { valid: boolean; error?: string } {
  if (!username) {
    return { valid: false, error: 'اسم المستخدم مطلوب ولا يمكن تركه فارغاً.' };
  }

  // 1. Check for spaces
  if (/\s/.test(username)) {
    return { valid: false, error: 'ممنوع وجود مسافات نهائياً في اسم المستخدم.' };
  }

  const trimmed = username.trim();

  // 2. Length constraints
  if (trimmed.length < 3) {
    return { valid: false, error: 'اسم المستخدم قصير جداً؛ يجب أن يتكون من 3 خانات على الأقل.' };
  }
  if (trimmed.length > 30) {
    return { valid: false, error: 'اسم المستخدم طويل جداً؛ الحد الأقصى 30 خانة.' };
  }

  // 3. Strict Character Whitelist: ONLY a-z, A-Z, dot (.), and underscore (_)
  const strictPattern = /^[a-zA-Z._]+$/;
  if (!strictPattern.test(trimmed)) {
    // Determine why it failed to give helpful Arabic feedback
    if (/[\u0600-\u06FF]/.test(trimmed)) {
      return { 
        valid: false, 
        error: 'اسم المستخدم لا يقبل الحروف العربية. مسموح فقط بالحروف الإنجليزية (كبيرة وصغيرة)، النقطة (.)، والشرطة السفلية (_).' 
      };
    }
    if (/[0-9]/.test(trimmed)) {
      return {
        valid: false,
        error: 'اسم المستخدم غير مقبول. وفقاً للقواعد يقبل فقط حروف إنجليزية (كبيرة وصغيرة)، النقطة (.)، والشرطة السفلية (_) بدون أرقام.'
      };
    }
    return { 
      valid: false, 
      error: 'اسم المستخدم يحتوي على رموز غير مسموحة. مسموح فقط بالحروف الإنجليزية (A-Z و a-z)، النقطة (.)، والشرطة السفلية (_) بس كده.' 
    };
  }

  // 4. Uniqueness Check (Strict Case-Sensitive ===)
  const isDuplicate = existingUsers.some(u => {
    if (!u.username) return false;
    // Exclude the user themselves if updating their own profile
    if (currentUserId && (u.id === currentUserId || (u as { uid?: string }).uid === currentUserId)) return false;
    return u.username.trim() === trimmed;
  });

  if (isDuplicate) {
    return { 
      valid: false, 
      error: `اسم المستخدم "${trimmed}" محجوز ومسجل بالفعل لخادم آخر. يرجى اختيار اسم مستخدم مميز.` 
    };
  }

  return { valid: true };
}

/**
 * Generates an unambiguous, Firebase-compliant random temporary password (10+ chars by default)
 * strictly using crypto.getRandomValues (throws if Web Crypto RNG is unavailable).
 */
export function generateRandomTempPassword(length = 10): string {
  const safeLength = Math.max(8, length);
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;

  const getRandomInt = (max: number): number => {
    if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
      throw new Error('Secure cryptographic random generator (crypto.getRandomValues) is unavailable.');
    }
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let value: number;
    do {
      crypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= limit);
    return value % max;
  };

  // Guarantee a readable prefix + mixed character classes
  const chars: string[] = [
    upper[getRandomInt(upper.length)],
    lower[getRandomInt(lower.length)],
    digits[getRandomInt(digits.length)]
  ];
  for (let i = chars.length; i < safeLength; i++) {
    chars.push(all[getRandomInt(all.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}
