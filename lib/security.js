import crypto from 'node:crypto';
import { verifyPassword } from './auth.js';

// ---------- 1. Startup Environment Validation ----------
export function validateStartupEnv({ strict = process.env.STRICT_ENV === '1' } = {}) {
  const warnings = [];
  const errors = [];
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && !process.env.SUPER_ADMIN_EMAIL) {
    (strict ? errors : warnings).push('SUPER_ADMIN_EMAIL is not set — /superadmin login will be disabled.');
  }
  if (isProd && (!process.env.SUPER_ADMIN_PASSWORD || process.env.SUPER_ADMIN_PASSWORD.length < 8)) {
    (strict ? errors : warnings).push('SUPER_ADMIN_PASSWORD is missing or shorter than 8 characters.');
  }
  if (process.env.WA_ENABLED === '1' && (!process.env.WA_PHONE_NUMBER_ID || !process.env.WA_ACCESS_TOKEN)) {
    errors.push('WA_ENABLED=1 requires both WA_PHONE_NUMBER_ID and WA_ACCESS_TOKEN.');
  }
  if (process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_SECRET) {
    errors.push('RAZORPAY_KEY_ID is set without RAZORPAY_KEY_SECRET.');
  }

  for (const w of warnings) console.warn(`[env warning] ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(`[env error] ${e}`);
    throw new Error(`Startup env validation failed: ${errors.join(' | ')}`);
  }
  return { ok: true, warnings, errors };
}

// ---------- 2. Field-Level Permission Allowlist (Anti-Mass Assignment) ----------
export function pickAllowedFields(source, allowedKeys) {
  const out = {};
  if (!source || typeof source !== 'object' || Array.isArray(source)) return out;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

export const FORBIDDEN_TENANT_FIELDS = new Set([
  'id', 'restaurant_id', 'role', 'password_hash', 'is_default_password', 'slug',
]);

// ---------- 3. Step-Up Authentication (Re-verify password for sensitive edits) ----------
export function verifyStepUpPassword(db, userId, suppliedPassword) {
  if (!userId || !suppliedPassword) return false;
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
  if (!row) return false;
  return verifyPassword(String(suppliedPassword), row.password_hash);
}

// ---------- 4. Strict Login / Reset Redirect Allowlist ----------
export function sanitizeRedirectUrl(rawUrl, allowedOrigins = [], fallback = '/') {
  if (!rawUrl) return fallback;
  const value = String(rawUrl).trim();
  // Always allow safe relative paths (reject protocol-relative "//evil.com")
  if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    if (allowedOrigins.includes(parsed.origin)) return parsed.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

// ---------- 5. PKCE (Proof Key for Code Exchange, S256) ----------
export function createPkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge, method: 'S256' };
}

export function verifyPkceChallenge(codeVerifier, expectedChallenge) {
  if (!codeVerifier || !expectedChallenge) return false;
  const computed = crypto.createHash('sha256').update(String(codeVerifier)).digest('base64url');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(String(expectedChallenge), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ---------- 6. Request Deadline (Strict Timeout Wrapper) ----------
export async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  return fetch(url, {
    ...options,
    signal: options.signal || AbortSignal.timeout(timeoutMs),
  });
}

// ---------- 7. Daily Auto-Rotating Table QR Tokens ----------
export function getOrCreateDailyQrToken(db, restaurantId, tableNumber, qrDate = new Date().toISOString().slice(0, 10)) {
  const existing = db
    .prepare('SELECT * FROM daily_qr_tokens WHERE restaurant_id = ? AND table_number = ? AND qr_date = ?')
    .get(restaurantId, tableNumber, qrDate);
  if (existing) return existing;

  const token = crypto.randomBytes(12).toString('hex');
  const now = Date.now();
  db.prepare(
    `INSERT OR IGNORE INTO daily_qr_tokens (restaurant_id, table_number, qr_date, token, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(restaurantId, tableNumber, qrDate, token, now);
  return db
    .prepare('SELECT * FROM daily_qr_tokens WHERE restaurant_id = ? AND table_number = ? AND qr_date = ?')
    .get(restaurantId, tableNumber, qrDate);
}

export function verifyDailyQrToken(db, restaurantId, tableNumber, token, qrDate = new Date().toISOString().slice(0, 10)) {
  if (!token) return false;
  const row = db
    .prepare('SELECT token FROM daily_qr_tokens WHERE restaurant_id = ? AND table_number = ? AND qr_date = ?')
    .get(restaurantId, tableNumber, qrDate);
  if (!row) return false;
  const a = Buffer.from(String(token), 'utf8');
  const b = Buffer.from(String(row.token), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ---------- 8. Haversine GPS Geofence Distance (Meters) ----------
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
