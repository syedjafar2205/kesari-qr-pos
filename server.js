import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDatabase, resetRestaurantDemoData, seedRestaurantContent } from './lib/db.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  getSessionUser,
  destroySession,
  sessionCookieHeader,
  clearCookieHeader,
} from './lib/auth.js';
import { generateQRSvg } from './lib/qrcode.js';
import {
  dispatchWhatsApp,
  dispatchWebhook,
  buildNewOrderMessage,
  buildDailySummaryMessage,
  buildReviewMessage,
} from './lib/whatsapp.js';
import { getLanAddresses, getPrimaryBaseUrl } from './lib/network.js';
import { loadEnvFile, getEnv } from './lib/env.js';
import { createRazorpayOrder, verifyRazorpaySignature, verifyRazorpayWebhook } from './lib/payments.js';
import {
  validateStartupEnv,
  pickAllowedFields,
  verifyStepUpPassword,
  getOrCreateDailyQrToken,
  verifyDailyQrToken,
  haversineMeters,
} from './lib/security.js';
import { rotateAllDailyQrTokens, archiveWalCheckpoint } from './lib/jobs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(path.join(__dirname, '.env'));
validateStartupEnv();

const PORT = Number(getEnv('PORT', 3000));
const DATA_DIR = path.resolve(getEnv('DATA_DIR', path.join(__dirname, 'data')));
const DB_PATH = path.join(DATA_DIR, 'kesari.sqlite');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'images', 'uploads');
const PLATFORM_DOMAIN = getEnv('PLATFORM_DOMAIN', '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, '');
const SUPER_ADMIN_EMAIL = getEnv('SUPER_ADMIN_EMAIL', '').toLowerCase().trim();
const SUPER_ADMIN_PASSWORD = getEnv('SUPER_ADMIN_PASSWORD', '');
const SUPER_ADMIN_COOKIE = 'zavlo_super';
const superSessions = new Map();
const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'api', 'admin', 'superadmin', 'demo', 'kesari-qr-pos', 'zavlo', 'mail', 'static']);

fs.mkdirSync(BACKUP_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = openDatabase(DB_PATH);

// SSE Client Registry per restaurantId
const sseClients = new Map();
function broadcast(restaurantId, event, data) {
  const set = sseClients.get(restaurantId);
  if (!set || set.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) {
    try {
      res.write(payload);
    } catch {
      set.delete(res);
    }
  }
}

// Track daily closing summaries already triggered today
const dailySummarySentDate = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function json(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...headers,
  });
  res.end(JSON.stringify(data));
}

function sendHtml(res, fileName, tenantSlug = '') {
  const full = path.join(PUBLIC_DIR, fileName);
  fs.readFile(full, 'utf8', (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const output = tenantSlug
      ? content.replace('</head>', `  <script>window.__ZAVLO_TENANT__ = ${JSON.stringify(tenantSlug)};</script>\n</head>`)
      : content;
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
    });
    res.end(output);
  });
}

function getHostWithoutPort(req) {
  const raw = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  return raw.replace(/:\d+$/, '');
}

function extractSubdomainSlug(req) {
  const host = getHostWithoutPort(req);
  if (!host) return '';
  let candidate = '';
  if (host.endsWith('.localhost')) {
    candidate = host.slice(0, -'.localhost'.length);
  } else if (PLATFORM_DOMAIN && host.endsWith(`.${PLATFORM_DOMAIN}`)) {
    candidate = host.slice(0, -(PLATFORM_DOMAIN.length + 1));
  } else {
    // Generic fallback when accessing via <slug>.<domain>.<tld> if not on Render/IP
    const parts = host.split('.');
    if (parts.length >= 3 && !/^\d+\.\d+\.\d+\.\d+$/.test(host) && !host.endsWith('.onrender.com')) {
      candidate = parts[0];
    }
  }
  if (!candidate || candidate.includes('.') || RESERVED_SUBDOMAINS.has(candidate)) return '';
  const row = db.prepare('SELECT slug FROM restaurants WHERE slug = ?').get(candidate);
  return row ? row.slug : '';
}

function getTenantBaseUrl(req, slug) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  const hostNoPort = rawHost.replace(/:\d+$/, '');
  const portSuffix = rawHost.includes(':') ? `:${rawHost.split(':')[1]}` : '';
  if (PLATFORM_DOMAIN) {
    return `${proto === 'https' || proto === 'http' ? proto : 'https'}://${slug}.${PLATFORM_DOMAIN}`;
  }
  if (hostNoPort === 'localhost' || hostNoPort.endsWith('.localhost')) {
    return `http://${slug}.localhost${portSuffix}`;
  }
  return `${proto}://${rawHost}/${slug}`;
}

function getSuperAdminSession(req) {
  const cookieHeader = req.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k !== SUPER_ADMIN_COOKIE) continue;
    const token = decodeURIComponent(part.slice(idx + 1).trim());
    const exp = superSessions.get(token);
    if (exp && exp > Date.now()) return token;
    superSessions.delete(token);
  }
  return null;
}

function generateStrongPassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function slugifyRestaurant(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function readBody(req, maxBytes = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getClientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

const loginAttempts = new Map();
function checkLoginRateLimit(ip) {
  const now = Date.now();
  const windowMs = 15 * 60_000;
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= 8) return false;
  entry.count += 1;
  return true;
}
function clearLoginRateLimit(ip) {
  loginAttempts.delete(ip);
}

function publicRestaurant(r) {
  if (!r) return null;
  const { wa_access_token, webhook_secret, payment_online_key_secret, payment_webhook_secret, table_pin, ...safe } = r;
  return {
    ...safe,
    wa_configured: Boolean(r.wa_phone_number_id && r.wa_access_token),
    webhook_configured: Boolean(r.webhook_url),
    razorpay_configured: Boolean(
      (r.payment_online_key_id || process.env.RAZORPAY_KEY_ID) &&
      (r.payment_online_key_secret || process.env.RAZORPAY_KEY_SECRET)
    ),
    table_pin_enabled: Boolean(r.table_pin_enabled),
  };
}

function getRestaurant(slug) {
  if (!slug || slug === 'default') {
    return db.prepare('SELECT * FROM restaurants ORDER BY id ASC LIMIT 1').get();
  }
  return db.prepare('SELECT * FROM restaurants WHERE slug = ?').get(slug);
}

const DEMO_RESTAURANT_SLUGS = new Set(['kesari-cafe', 'ember-and-bun', 'nizams-biryani']);
const ALIAS_SLUG_MAP = {
  restaurant1: 'kesari-cafe', reteun1: 'kesari-cafe', 'kesari-cafe': 'kesari-cafe',
  restaurant2: 'ember-and-bun', reteun2: 'ember-and-bun', 'ember-and-bun': 'ember-and-bun',
  restaurant3: 'nizams-biryani', reteun3: 'nizams-biryani', 'nizams-biryani': 'nizams-biryani',
  restaurant4: 'stack-burg', reteun4: 'stack-burg', 'stack-burg': 'stack-burg',
};

function requireAuth(req, res, slug, ownerOnly = false) {
  const user = getSessionUser(db, req);
  if (!user) {
    json(res, 401, { error: 'Please sign in to continue.' });
    return null;
  }
  const rest = getRestaurant(ALIAS_SLUG_MAP[slug] || slug);
  if (!rest) {
    json(res, 404, { error: 'Restaurant not found.' });
    return null;
  }
  if (user.restaurant_id !== rest.id) {
    json(res, 403, { error: 'Access denied for this restaurant.' });
    return null;
  }
  if (ownerOnly && user.role !== 'owner') {
    json(res, 403, { error: 'Owner access required.' });
    return null;
  }
  return { user, rest };
}

// Protect ALL internal pages (real AND demo) — demo login screens still have 1-click Fill Owner / Fill Staff buttons!
function serveProtectedPage(req, res, rawSlug, fileName, ownerOnly = false, injectTenant = '') {
  const slug = ALIAS_SLUG_MAP[rawSlug] || rawSlug;
  const rest = getRestaurant(slug);
  if (!rest) {
    return sendHtml(res, '404.html');
  }
  const user = getSessionUser(db, req);
  const authorized = user && user.restaurant_id === rest.id && (!ownerOnly || user.role === 'owner');
  if (!authorized) {
    const loginPath = injectTenant && !String(req.url || '').startsWith(`/${slug}`)
      ? '/dashboard'
      : `/${encodeURIComponent(slug)}/dashboard`;
    res.writeHead(302, { Location: loginPath, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  return sendHtml(res, fileName, injectTenant);
}

function hydrateOrders(orders) {
  if (!orders.length) return [];
  const stmt = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
  return orders.map((o) => ({ ...o, items: stmt.all(o.id) }));
}

function computeStats(rid, sinceMs) {
  const rows = db
    .prepare(
      `SELECT id, subtotal, tax, total, status, payment_status, payment_method, table_number, session_closed, created_at
       FROM orders
       WHERE restaurant_id = ? AND created_at >= ? AND status != 'cancelled'
       ORDER BY created_at ASC`
    )
    .all(rid, sinceMs);

  let totalSales = 0;
  let paidSales = 0;
  const paySplit = { upi: 0, cash: 0, card: 0, online: 0, unpaid: 0 };
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: 0, orders: 0 }));

  for (const r of rows) {
    totalSales += r.total;
    const hr = new Date(r.created_at).getHours();
    hourly[hr].sales += r.total;
    hourly[hr].orders += 1;
    if (r.payment_status === 'paid') {
      paidSales += r.total;
      const m = r.payment_method || 'cash';
      paySplit[m] = (paySplit[m] || 0) + r.total;
    } else {
      paySplit.unpaid += r.total;
    }
  }

  const topDishes = db
    .prepare(
      `SELECT oi.name, SUM(oi.quantity) AS qty, SUM(oi.quantity * oi.price) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.restaurant_id = ? AND o.created_at >= ? AND o.status != 'cancelled'
       GROUP BY oi.name
       ORDER BY qty DESC
       LIMIT 5`
    )
    .all(rid, sinceMs);

  const openTables = db
    .prepare(
      `SELECT COUNT(DISTINCT table_number) AS c FROM orders
       WHERE restaurant_id = ? AND session_closed = 0 AND status != 'cancelled'`
    )
    .get(rid).c;

  return {
    ordersCount: rows.length,
    totalSales: Math.round(totalSales),
    paidSales: Math.round(paidSales),
    avgOrderValue: rows.length ? Math.round(totalSales / rows.length) : 0,
    openTables,
    topDishes,
    topDish: topDishes[0]?.name || '',
    paySplit,
    hourly,
  };
}

function buildUpiUri(rest, amount, note) {
  if (!rest.upi_id) return '';
  const params = new URLSearchParams({
    pa: rest.upi_id,
    pn: rest.upi_name || rest.name,
    am: Number(amount).toFixed(2),
    cu: 'INR',
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function recomputeTableStatus(rid, tableNumber) {
  const openOrders = db
    .prepare(
      `SELECT COUNT(*) AS c, MIN(created_at) AS first_at FROM orders
       WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled'`
    )
    .get(rid, tableNumber);
  const openBill = db
    .prepare(
      `SELECT COUNT(*) AS c FROM service_alerts
       WHERE restaurant_id = ? AND table_number = ? AND alert_type = 'bill' AND status = 'open'`
    )
    .get(rid, tableNumber).c;
  const existingTbl = db.prepare('SELECT status, needs_cleaning FROM tables WHERE restaurant_id = ? AND number = ?').get(rid, tableNumber);
  let status = 'free';
  if (openBill > 0) status = 'bill_requested';
  else if (openOrders.c > 0) status = 'occupied';
  else if (existingTbl && existingTbl.needs_cleaning) status = 'needs_cleaning';
  db.prepare(
    'UPDATE tables SET status = ?, opened_at = ?, needs_cleaning = ? WHERE restaurant_id = ? AND number = ?'
  ).run(status, status === 'free' || status === 'needs_cleaning' ? null : openOrders.first_at || Date.now(), status === 'needs_cleaning' ? 1 : 0, rid, tableNumber);
  return status;
}

function hydrateOrderWithWindow(rest, order) {
  if (!order) return null;
  const winSec = Number(rest.edit_window_sec) || 120;
  const editableUntil = order.created_at + winSec * 1000;
  return {
    ...order,
    edit_window_sec: winSec,
    editable_until: editableUntil,
    can_modify: order.status === 'new' && Date.now() < editableUntil,
  };
}

function createOrderCode(rid) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ?').get(rid).c;
  return `ORD-${String(100 + count + 1)}`;
}

function createInvoiceNo(rest) {
  const prefix = rest.name.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'RS';
  const count = db.prepare('SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ?').get(rest.id).c;
  return `${prefix}/26-27/${String(count + 1).padStart(4, '0')}`;
}

function parseModifiersJson(str) {
  try {
    const v = JSON.parse(str || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function resolveModifiers(dish, chosenLabels) {
  const groups = parseModifiersJson(dish.modifiers_json);
  const wanted = Array.isArray(chosenLabels) ? chosenLabels.map((x) => String(x).trim()) : [];
  const valid = [];
  let extra = 0;
  for (const g of groups) {
    for (const opt of g.options || []) {
      if (wanted.includes(opt.label)) {
        valid.push(opt.label);
        extra += Number(opt.price) || 0;
      }
    }
  }
  return { labels: valid, text: valid.join(', '), extra };
}

function estimateKitchenEta(rid, extraPrepMins = 0) {
  const queue = db
    .prepare(
      `SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND status IN ('new', 'cooking')`
    )
    .get(rid).c;
  return Math.min(45, Math.max(5, Math.round(extraPrepMins + queue * 2.5)));
}

function evaluatePromo(rid, rawCode, subtotal) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { code: '', discount: 0, promo: null };
  const promo = db
    .prepare('SELECT * FROM promos WHERE restaurant_id = ? AND UPPER(code) = ? AND is_active = 1')
    .get(rid, code);
  if (!promo) return { error: `Promo code "${code}" is invalid or inactive.` };
  if (subtotal < promo.min_order) {
    return { error: `${promo.code} needs minimum order ₹${promo.min_order}.` };
  }
  const discount =
    promo.type === 'percent'
      ? Math.round((subtotal * promo.value) / 100)
      : Math.round(Math.min(subtotal, promo.value));
  return { code: promo.code, discount, promo };
}

// Run SQLite online backup
export function runBackup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `kesari-backup-${stamp}.sqlite`;
  const target = path.join(BACKUP_DIR, fileName);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  const stat = fs.statSync(target);
  return { fileName, sizeBytes: stat.size, createdAt: Date.now() };
}

function startOfDayMs() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function startOfMonthMs() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Automated closing-time WhatsApp summary check every 60s
setInterval(async () => {
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const todayKey = now.toISOString().slice(0, 10);
  const rests = db.prepare('SELECT * FROM restaurants WHERE wa_auto_daily_summary = 1').all();
  for (const r of rests) {
    if (r.closing_time === hhmm && dailySummarySentDate.get(r.id) !== todayKey) {
      dailySummarySentDate.set(r.id, todayKey);
      const stats = computeStats(r.id, startOfDayMs());
      const msg = buildDailySummaryMessage(r, stats);
      await dispatchWhatsApp(db, {
        restaurant: r,
        recipientType: 'owner',
        toPhone: r.wa_owner_phone,
        messageType: 'daily_summary',
        bodyText: msg,
        broadcast,
      });
      await dispatchWebhook(db, { restaurant: r, event: 'day.closed', payload: stats });
    }
  }
}, 60_000).unref();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`);
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method || 'GET';

    // ---------- Static assets ----------
    if (
      method === 'GET' &&
      (pathname.startsWith('/css/') ||
        pathname.startsWith('/js/') ||
        pathname.startsWith('/images/') ||
        /^\/manifest(-[a-z]+)?\.json$/.test(pathname) ||
        pathname === '/sw.js' ||
        pathname === '/favicon.ico')
    ) {
      const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      const fullPath = path.join(PUBLIC_DIR, safePath);
      if (!fullPath.startsWith(PUBLIC_DIR)) return json(res, 403, { error: 'Forbidden' });
      fs.readFile(fullPath, (err, content) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.svg' || ext === '.png' ? 'public, max-age=3600' : 'no-cache',
        });
        res.end(content);
      });
      return;
    }

    // ---------- Subdomain Tenant Detection (<slug>.zavlo.com / <slug>.localhost) ----------
    const tenantSlug = extractSubdomainSlug(req);

    // ---------- HTML Page Routes (Subdomain Multi-Tenant + Standalone Demo URLs) ----------
    if (method === 'GET') {
      if (tenantSlug) {
        if (pathname === '/' || pathname === '/index.html' || pathname === '/menu' || pathname === '/guest' || /^\/table\/\d+\/?$/.test(pathname)) {
          return sendHtml(res, 'guest.html', tenantSlug);
        }
        if (pathname === '/kitchen') return serveProtectedPage(req, res, tenantSlug, 'kitchen.html', false, tenantSlug);
        if (pathname === '/display') return serveProtectedPage(req, res, tenantSlug, 'display.html', false, tenantSlug);
        if (pathname === '/admin' || pathname === '/dashboard') return sendHtml(res, 'admin.html', tenantSlug);
        if (pathname === '/automation') return serveProtectedPage(req, res, tenantSlug, 'automation.html', true, tenantSlug);
        if (pathname === '/qr-print' || pathname === '/qr') return serveProtectedPage(req, res, tenantSlug, 'qr-print.html', true, tenantSlug);
        if (/^\/print\/(kot|bill)\/[^/]+/.test(pathname)) return serveProtectedPage(req, res, tenantSlug, 'print.html', false, tenantSlug);
      }
      if (pathname === '/superadmin' || pathname === '/superadmin/') return sendHtml(res, 'superadmin.html');
      if (pathname === '/' || pathname === '/index.html') return sendHtml(res, 'index.html');
      if (pathname === '/demo') {
        res.writeHead(302, { Location: '/kesari-cafe' });
        res.end();
        return;
      }
      const restAliasMatch = pathname.match(/^\/(restaurant[1-4]|reteun[1-4]|kesari-cafe|ember-and-bun|nizams-biryani|stack-burg)(\/.*)?$/);
      if (restAliasMatch) {
        const aliasSlug = ALIAS_SLUG_MAP[restAliasMatch[1]] || restAliasMatch[1];
        const subPage = (restAliasMatch[2] || '').replace(/\/+$/, '');
        if (subPage === '/kitchen') return serveProtectedPage(req, res, aliasSlug, 'kitchen.html', false);
        if (subPage === '/display') return serveProtectedPage(req, res, aliasSlug, 'display.html', false);
        if (subPage === '/dashboard' || subPage === '/admin') return sendHtml(res, 'admin.html');
        if (subPage === '/automation') return serveProtectedPage(req, res, aliasSlug, 'automation.html', true);
        if (subPage === '/qr' || subPage === '/qr-print') return serveProtectedPage(req, res, aliasSlug, 'qr-print.html', true);
        if (/^\/print\/(kot|bill)\/[^/]+$/.test(subPage)) return serveProtectedPage(req, res, aliasSlug, 'print.html', false);
        if (subPage === '' || /^\/table\/\d+$/.test(subPage) || subPage === '/menu') return sendHtml(res, 'guest.html');
      }
      // Clean root-level slug routes for ALL registered restaurants: /:slug, /:slug/dashboard, /:slug/kitchen, etc.
      const slugRouteMatch = pathname.match(/^\/([a-z0-9][a-z0-9-]{1,48})(\/.*)?$/);
      if (slugRouteMatch && !RESERVED_SUBDOMAINS.has(slugRouteMatch[1]) && !['kitchen', 'display', 'dashboard', 'automation', 'qr', 'qr-print', 'playbook', 'privacy', 'table', 'print', 'guest', 'r', 'css', 'js', 'images'].includes(slugRouteMatch[1])) {
        const exists = db.prepare('SELECT slug FROM restaurants WHERE slug = ?').get(slugRouteMatch[1]);
        if (exists) {
          const subPage = (slugRouteMatch[2] || '').replace(/\/+$/, '');
          if (subPage === '/kitchen') return serveProtectedPage(req, res, exists.slug, 'kitchen.html', false, exists.slug);
          if (subPage === '/display') return serveProtectedPage(req, res, exists.slug, 'display.html', false, exists.slug);
          if (subPage === '/dashboard' || subPage === '/admin') return sendHtml(res, 'admin.html', exists.slug);
          if (subPage === '/automation') return serveProtectedPage(req, res, exists.slug, 'automation.html', true, exists.slug);
          if (subPage === '/qr' || subPage === '/qr-print') return serveProtectedPage(req, res, exists.slug, 'qr-print.html', true, exists.slug);
          if (/^\/print\/(kot|bill)\/[^/]+$/.test(subPage)) return serveProtectedPage(req, res, exists.slug, 'print.html', false, exists.slug);
          if (subPage === '' || /^\/table\/\d+$/.test(subPage) || subPage === '/menu') return sendHtml(res, 'guest.html', exists.slug);
        }
      }
      const rSubMatch = pathname.match(/^\/r\/([^/]+)(\/.*)?$/);
      if (rSubMatch) {
        const rSlug = decodeURIComponent(rSubMatch[1]);
        const rSub = (rSubMatch[2] || '').replace(/\/+$/, '');
        if (rSub === '/kitchen') return serveProtectedPage(req, res, rSlug, 'kitchen.html', false);
        if (rSub === '/display') return serveProtectedPage(req, res, rSlug, 'display.html', false);
        if (rSub === '/automation') return serveProtectedPage(req, res, rSlug, 'automation.html', true);
        if (rSub === '/qr' || rSub === '/qr-print') return serveProtectedPage(req, res, rSlug, 'qr-print.html', true);
        if (/^\/print\/(kot|bill)\/[^/]+/.test(rSub)) return serveProtectedPage(req, res, rSlug, 'print.html', false);
      }
      if (pathname === '/kitchen' || /^\/r\/[^/]+\/kitchen\/?$/.test(pathname)) return serveProtectedPage(req, res, 'default', 'kitchen.html', false);
      if (pathname === '/display' || /^\/r\/[^/]+\/display\/?$/.test(pathname)) return serveProtectedPage(req, res, 'default', 'display.html', false);
      if (pathname === '/admin' || pathname === '/dashboard' || /^\/r\/[^/]+\/(admin|dashboard)\/?$/.test(pathname)) return sendHtml(res, 'admin.html');
      if (pathname === '/automation' || /^\/r\/[^/]+\/automation\/?$/.test(pathname)) return serveProtectedPage(req, res, 'default', 'automation.html', true);
      if (pathname === '/qr-print' || pathname === '/qr' || /^\/r\/[^/]+\/(qr-print|qr)\/?$/.test(pathname)) return serveProtectedPage(req, res, 'default', 'qr-print.html', true);
      if (pathname === '/playbook') return sendHtml(res, 'playbook.html');
      if (pathname === '/privacy') return sendHtml(res, 'privacy.html');
      if (/^\/print\/(kot|bill)\/[^/]+/.test(pathname) || /^\/r\/[^/]+\/print\/(kot|bill)\/[^/]+/.test(pathname)) {
        return serveProtectedPage(req, res, 'default', 'print.html', false);
      }
      if (/^\/table\/\d+\/?$/.test(pathname) || /^\/r\/[^/]+\/table\/\d+\/?$/.test(pathname)) {
        return sendHtml(res, 'guest.html');
      }
      if (pathname === '/guest' || /^\/r\/[^/]+\/?$/.test(pathname)) return sendHtml(res, 'guest.html');
    }

    // ---------- Caddy On-Demand TLS Ask Endpoint (allows SSL only for registered subdomains) ----------
    if (method === 'GET' && pathname === '/api/caddy-ask') {
      const domain = String(url.searchParams.get('domain') || '').toLowerCase().trim();
      if (!domain) return json(res, 400, { error: 'domain required' });
      if (PLATFORM_DOMAIN && (domain === PLATFORM_DOMAIN || domain === `www.${PLATFORM_DOMAIN}`)) {
        res.writeHead(200);
        res.end('ok');
        return;
      }
      if (PLATFORM_DOMAIN && domain.endsWith(`.${PLATFORM_DOMAIN}`)) {
        const sub = domain.slice(0, -(PLATFORM_DOMAIN.length + 1));
        if (!sub.includes('.') && !RESERVED_SUBDOMAINS.has(sub)) {
          const exists = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get(sub);
          if (exists) {
            res.writeHead(200);
            res.end('ok');
            return;
          }
        }
      }
      res.writeHead(404);
      res.end('not allowed');
      return;
    }

    // ---------- Zavlo Super-Admin API (Manage & Register All Restaurants) ----------
    if (pathname.startsWith('/api/superadmin/')) {
      const ip = getClientIp(req);

      if (method === 'POST' && pathname === '/api/superadmin/login') {
        if (!checkLoginRateLimit(ip)) return json(res, 429, { error: 'Too many login attempts. Try again in 15 minutes.' });
        if (!SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD) {
          return json(res, 503, { error: 'Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD in your .env file to enable Super Admin login.' });
        }
        const body = await readBody(req);
        const email = String(body.email || '').toLowerCase().trim();
        const password = String(body.password || '');
        const emailOk = email.length === SUPER_ADMIN_EMAIL.length && crypto.timingSafeEqual(Buffer.from(email), Buffer.from(SUPER_ADMIN_EMAIL));
        const passOk = password.length === SUPER_ADMIN_PASSWORD.length && crypto.timingSafeEqual(Buffer.from(password), Buffer.from(SUPER_ADMIN_PASSWORD));
        if (!emailOk || !passOk) {
          return json(res, 401, { error: 'Invalid Super Admin credentials.' });
        }
        clearLoginRateLimit(ip);
        const token = crypto.randomBytes(32).toString('hex');
        const maxAgeSec = 7 * 24 * 60 * 60;
        superSessions.set(token, Date.now() + maxAgeSec * 1000);
        const isHttps = String(req.headers['x-forwarded-proto'] || '').includes('https');
        return json(
          res,
          200,
          { ok: true, email: SUPER_ADMIN_EMAIL, platformDomain: PLATFORM_DOMAIN },
          { 'Set-Cookie': `${SUPER_ADMIN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}` }
        );
      }

      if (method === 'POST' && pathname === '/api/superadmin/logout') {
        const tok = getSuperAdminSession(req);
        if (tok) superSessions.delete(tok);
        return json(res, 200, { ok: true }, { 'Set-Cookie': `${SUPER_ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` });
      }

      if (method === 'GET' && pathname === '/api/superadmin/me') {
        const tok = getSuperAdminSession(req);
        return json(res, 200, {
          authenticated: Boolean(tok),
          configured: Boolean(SUPER_ADMIN_EMAIL && SUPER_ADMIN_PASSWORD),
          email: tok ? SUPER_ADMIN_EMAIL : null,
          platformDomain: PLATFORM_DOMAIN,
        });
      }

      // All endpoints below require Super Admin session
      if (!getSuperAdminSession(req)) {
        return json(res, 401, { error: 'Super Admin login required.' });
      }

      if (method === 'GET' && pathname === '/api/superadmin/restaurants') {
        const rows = db
          .prepare(
            `SELECT r.id, r.slug, r.name, r.tagline, r.brand_color, r.phone, r.upi_id, r.gstin, r.created_at,
                    (SELECT COUNT(*) FROM tables t WHERE t.restaurant_id = r.id) AS tables_count,
                    (SELECT COUNT(*) FROM orders o WHERE o.restaurant_id = r.id AND o.status != 'cancelled') AS orders_count,
                    (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.restaurant_id = r.id AND o.status != 'cancelled') AS total_sales,
                    (SELECT email FROM users u WHERE u.restaurant_id = r.id AND u.role = 'owner' ORDER BY id ASC LIMIT 1) AS owner_email
             FROM restaurants r
             ORDER BY r.id DESC`
          )
          .all()
          .map((r) => {
            const url = getTenantBaseUrl(req, r.slug);
            return {
              ...r,
              total_sales: Math.round(Number(r.total_sales || 0)),
              url,
              kitchen_url: `${url}/kitchen`,
              admin_url: `${url}/admin`,
              qr_url: `${url}/qr-print`,
            };
          });
        return json(res, 200, { restaurants: rows, platformDomain: PLATFORM_DOMAIN });
      }

      if (method === 'POST' && pathname === '/api/superadmin/restaurants') {
        const b = await readBody(req);
        const name = String(b.name || '').trim();
        if (!name) return json(res, 400, { error: 'Restaurant name is required.' });
        const slug = slugifyRestaurant(b.slug || name);
        if (!slug || RESERVED_SUBDOMAINS.has(slug)) {
          return json(res, 400, { error: `Subdomain "${slug || b.slug}" is invalid or reserved.` });
        }
        if (db.prepare('SELECT id FROM restaurants WHERE slug = ?').get(slug)) {
          return json(res, 409, { error: `A restaurant with subdomain "${slug}" already exists.` });
        }
        const tablesCount = Math.max(1, Math.min(200, Math.floor(Number(b.tables || 10))));
        const ownerEmail = String(b.owner_email || `owner@${slug}.${PLATFORM_DOMAIN || 'local'}`).toLowerCase().trim();
        const staffEmail = String(b.staff_email || `kitchen@${slug}.${PLATFORM_DOMAIN || 'local'}`).toLowerCase().trim();
        if (db.prepare('SELECT id FROM users WHERE email = ?').get(ownerEmail)) {
          return json(res, 409, { error: `Owner email "${ownerEmail}" is already registered.` });
        }
        if (db.prepare('SELECT id FROM users WHERE email = ?').get(staffEmail)) {
          return json(res, 409, { error: `Staff email "${staffEmail}" is already registered.` });
        }

        const ownerPassword = String(b.owner_password || '').trim() || generateStrongPassword(12);
        const staffPassword = String(b.staff_password || '').trim() || generateStrongPassword(10);
        const brandColor = /^#[0-9a-fA-F]{6}$/.test(b.brand_color || '') ? b.brand_color : '#F26B1D';
        const phone = String(b.phone || '').trim();
        const upiId = String(b.upi_id || '').trim();
        const gstin = String(b.gstin || '').trim();
        const now = Date.now();

        const info = db
          .prepare(
            `INSERT INTO restaurants
             (slug, name, tagline, brand_color, currency, address, phone, gstin, cgst_pct, sgst_pct, gst_enabled, upi_id, upi_name, wa_owner_phone, created_at)
             VALUES (?, ?, ?, ?, '₹', ?, ?, ?, 2.5, 2.5, ?, ?, ?, ?, ?)`
          )
          .run(
            slug,
            name,
            String(b.tagline || 'Powered by Zavlo Technologies'),
            brandColor,
            String(b.address || ''),
            phone,
            gstin,
            gstin ? 1 : 0,
            upiId,
            name,
            phone,
            now
          );
        const rid = Number(info.lastInsertRowid);

        const insTable = db.prepare('INSERT INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, 4, ?)');
        for (let t = 1; t <= tablesCount; t++) {
          insTable.run(rid, t, `Table ${t}`, 'Main Hall', 'free');
        }

        const insUser = db.prepare(
          'INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
        );
        insUser.run(rid, ownerEmail, `${name} Owner`, 'owner', hashPassword(ownerPassword), now);
        insUser.run(rid, staffEmail, `${name} Kitchen`, 'staff', hashPassword(staffPassword), now);

        if (b.seed_starter_menu !== false) {
          seedRestaurantContent(db, rid, now, false);
        }

        const tenantUrl = getTenantBaseUrl(req, slug);
        const welcomeText = [
          `Welcome to Zavlo Technologies! 🎉`,
          `${name} is now LIVE:`,
          `Guest Menu: ${tenantUrl}`,
          `Kitchen Screen: ${tenantUrl}/kitchen`,
          `Owner Dashboard: ${tenantUrl}/admin`,
          `Print Table QRs: ${tenantUrl}/qr-print`,
          `Owner Login: ${ownerEmail} / ${ownerPassword}`,
          `Staff Login: ${staffEmail} / ${staffPassword}`,
        ].join('\n');
        const waDigits = phone.replace(/\D/g, '');
        const waTarget = waDigits.length === 10 ? `91${waDigits}` : waDigits;
        const waWelcomeUrl = waTarget
          ? `https://wa.me/${waTarget}?text=${encodeURIComponent(welcomeText)}`
          : `https://wa.me/?text=${encodeURIComponent(welcomeText)}`;

        return json(res, 201, {
          restaurant: {
            id: rid,
            slug,
            name,
            tables_count: tablesCount,
            url: tenantUrl,
            kitchen_url: `${tenantUrl}/kitchen`,
            admin_url: `${tenantUrl}/admin`,
            qr_url: `${tenantUrl}/qr-print`,
          },
          credentials: {
            ownerEmail,
            ownerPassword,
            staffEmail,
            staffPassword,
          },
          waWelcomeUrl,
        });
      }

      return json(res, 404, { error: 'Super Admin endpoint not found.' });
    }

    // ---------- Public API: Health Check (Docker / UptimeRobot) ----------
    if (method === 'GET' && pathname === '/api/health') {
      const ok = db.prepare('SELECT 1 AS ok').get()?.ok === 1;
      let clients = 0;
      for (const s of sseClients.values()) clients += s.size;
      return json(res, ok ? 200 : 503, {
        status: ok ? 'healthy' : 'unhealthy',
        uptimeSec: Math.round(process.uptime()),
        sseClients: clients,
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        time: new Date().toISOString(),
      });
    }

    // ---------- Public API: Info & QR ----------
    if (method === 'GET' && pathname === '/api/info') {
      const addrs = getLanAddresses();
      const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const reqHost = String(req.headers.host || '').trim();
      const isPublicHost = reqHost && !/^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)(:\d+)?$/.test(reqHost);
      const baseUrl = isPublicHost ? `${fwdProto || 'https'}://${reqHost}` : getPrimaryBaseUrl(PORT);
      const backups = fs
        .readdirSync(BACKUP_DIR)
        .filter((f) => f.endsWith('.sqlite'))
        .sort()
        .reverse()
        .slice(0, 10)
        .map((f) => {
          const st = fs.statSync(path.join(BACKUP_DIR, f));
          return { fileName: f, sizeBytes: st.size, mtime: st.mtimeMs };
        });
      return json(res, 200, {
        ok: true,
        port: PORT,
        lanAddresses: addrs,
        primaryBaseUrl: baseUrl,
        nodeVersion: process.version,
        backups,
        demoCredentials: {
          ownerEmail: 'owner@kesaricafe.demo',
          staffEmail: 'kitchen@kesaricafe.demo',
          note: 'Change default passwords in Settings before going live.',
        },
      });
    }

    if (method === 'GET' && pathname === '/api/qr') {
      const data = url.searchParams.get('data') || getPrimaryBaseUrl(PORT);
      const size = Math.min(800, Math.max(80, Number(url.searchParams.get('size') || 260)));
      const dark = /^#[0-9a-fA-F]{6}$/.test(url.searchParams.get('dark') || '') ? url.searchParams.get('dark') : '#000000';
      const svg = generateQRSvg(data, { size, margin: 4, dark });
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=600',
      });
      res.end(svg);
      return;
    }

    if (method === 'GET' && pathname === '/api/restaurants') {
      // Only expose public showcase demo restaurants here; real restaurants live in /superadmin only
      const rows = db
        .prepare("SELECT id, slug, name, tagline, brand_color, cuisine_type, currency FROM restaurants WHERE slug IN ('kesari-cafe', 'ember-and-bun', 'nizams-biryani') ORDER BY id ASC")
        .all();
      return json(res, 200, { restaurants: rows });
    }

    // Create new multi-tenant restaurant (Owner only)
    if (method === 'POST' && pathname === '/api/restaurants') {
      const auth = requireAuth(req, res, 'default', true);
      if (!auth) return;
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      if (!name) return json(res, 400, { error: 'Restaurant name is required.' });
      const slug = String(body.slug || name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!slug) return json(res, 400, { error: 'Invalid slug.' });
      const existing = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get(slug);
      if (existing) return json(res, 409, { error: 'A restaurant with that slug already exists.' });
      const info = db
        .prepare(
          `INSERT INTO restaurants (slug, name, tagline, brand_color, currency, upi_id, upi_name, wa_owner_phone, created_at)
           VALUES (?, ?, ?, ?, '₹', ?, ?, ?, ?)`
        )
        .run(
          slug,
          name,
          String(body.tagline || 'Freshly prepared, order right from your table'),
          /^#[0-9a-fA-F]{6}$/.test(body.brand_color || '') ? body.brand_color : '#F26B1D',
          String(body.upi_id || `${slug}@upi`),
          name,
          String(body.phone || ''),
          Date.now()
        );
      const newRid = Number(info.lastInsertRowid);
      seedRestaurantContent(db, newRid, Date.now(), false);
      return json(res, 201, { restaurant: publicRestaurant(db.prepare('SELECT * FROM restaurants WHERE id = ?').get(newRid)) });
    }

    // ---------- Auth Routes ----------
    if (method === 'POST' && pathname === '/api/auth/login') {
      const ip = getClientIp(req);
      if (!checkLoginRateLimit(ip)) {
        return json(res, 429, { error: 'Too many login attempts. Please wait 15 minutes and try again.' });
      }
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return json(res, 401, { error: 'Invalid email or password.' });
      }
      clearLoginRateLimit(ip);
      const { token } = createSession(db, user.id);
      const isHttps = req.headers['x-forwarded-proto'] === 'https';
      return json(
        res,
        200,
        {
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            is_default_password: Boolean(user.is_default_password),
          },
        },
        { 'Set-Cookie': sessionCookieHeader(token, undefined, isHttps) }
      );
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      destroySession(db, req);
      return json(res, 200, { ok: true }, { 'Set-Cookie': clearCookieHeader() });
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const user = getSessionUser(db, req);
      if (!user) return json(res, 401, { error: 'Not signed in.' });
      return json(res, 200, {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          is_default_password: Boolean(user.is_default_password),
        },
      });
    }

    if (method === 'POST' && pathname === '/api/auth/change-password') {
      const user = getSessionUser(db, req);
      if (!user) return json(res, 401, { error: 'Please sign in.' });
      const body = await readBody(req);
      const next = String(body.newPassword || '');
      if (next.length < 8) return json(res, 400, { error: 'Password must be at least 8 characters.' });
      const currentRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
      if (!verifyPassword(String(body.currentPassword || ''), currentRow.password_hash)) {
        return json(res, 400, { error: 'Current password is incorrect.' });
      }
      db.prepare('UPDATE users SET password_hash = ?, is_default_password = 0 WHERE id = ?').run(
        hashPassword(next),
        user.id
      );
      return json(res, 200, { ok: true });
    }

    // ---------- Download backup ----------
    if (method === 'GET' && pathname.startsWith('/api/backup/download/')) {
      const auth = requireAuth(req, res, 'default', true);
      if (!auth) return;
      const file = path.basename(pathname.slice('/api/backup/download/'.length));
      if (!file.endsWith('.sqlite')) return json(res, 400, { error: 'Invalid file.' });
      const full = path.join(BACKUP_DIR, file);
      if (!fs.existsSync(full)) return json(res, 404, { error: 'Backup not found.' });
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${file}"`,
      });
      fs.createReadStream(full).pipe(res);
      return;
    }

    // ---------- Restaurant-scoped API: /api/r/:slug/... ----------
    const restMatch = pathname.match(/^\/api\/r\/([^/]+)(\/.*)?$/);
    if (restMatch) {
      const slug = restMatch[1];
      const sub = restMatch[2] || '/';
      const rest = getRestaurant(slug);
      if (!rest) return json(res, 404, { error: `Restaurant "${slug}" not found.` });

      // SSE Live Events Stream
      if (method === 'GET' && sub === '/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ restaurantId: rest.id, time: Date.now() })}\n\n`);
        let set = sseClients.get(rest.id);
        if (!set) {
          set = new Set();
          sseClients.set(rest.id, set);
        }
        set.add(res);
        const ping = setInterval(() => {
          try { res.write(': ping\n\n'); } catch { clearInterval(ping); }
        }, 25_000);
        req.on('close', () => {
          clearInterval(ping);
          set.delete(res);
        });
        return;
      }

      // Guest: Get full menu (with parsed modifiers, promos & live kitchen ETA!)
      if (method === 'GET' && sub === '/menu') {
        const categories = db
          .prepare('SELECT * FROM categories WHERE restaurant_id = ? ORDER BY sort_order ASC, id ASC')
          .all(rest.id);
        const items = db
          .prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY sort_order ASC, id ASC')
          .all(rest.id)
          .map((i) => ({
            ...i,
            modifiers: parseModifiersJson(i.modifiers_json),
          }));
        const tables = db
          .prepare('SELECT * FROM tables WHERE restaurant_id = ? ORDER BY number ASC')
          .all(rest.id);
        const promos = db
          .prepare('SELECT id, code, label, type, value, min_order, is_active FROM promos WHERE restaurant_id = ? AND is_active = 1')
          .all(rest.id);
        return json(res, 200, {
          restaurant: publicRestaurant(rest),
          categories,
          items,
          tables,
          promos,
          kitchenEtaMins: estimateKitchenEta(rest.id, 6),
        });
      }

      // Guest: Validate promo code
      if (method === 'POST' && sub === '/promos/validate') {
        const body = await readBody(req);
        const ev = evaluatePromo(rest.id, body.code, Number(body.subtotal) || 0);
        if (ev.error) return json(res, 400, { error: ev.error });
        return json(res, 200, { code: ev.code, discount: ev.discount, label: ev.promo?.label || '' });
      }

      // Live QR Scan Ping (powers real-time "Just Scanned!" pulse on QR Scanner wall & Dashboard)
      const scanMatch = sub.match(/^\/table\/(\d+)\/scan$/);
      if (method === 'POST' && scanMatch) {
        const tableNumber = Number(scanMatch[1]);
        const ts = Date.now();
        broadcast(rest.id, 'table_scanned', { tableNumber, scannedAt: ts, restaurant: rest.name });
        return json(res, 200, { ok: true, tableNumber, scannedAt: ts });
      }

      // Public live status summary per table for Real-Time QR Scanner Wall (no private guest PII)
      if (method === 'GET' && sub === '/qr-live') {
        const tables = db.prepare('SELECT number, label, zone, seats, status, needs_cleaning FROM tables WHERE restaurant_id = ? ORDER BY number ASC').all(rest.id);
        const sums = db.prepare(
          `SELECT table_number, COUNT(*) AS orders, SUM(total) AS total,
                  MAX(CASE WHEN payment_status = 'pending_verification' THEN 1 ELSE 0 END) AS pay_pending
           FROM orders WHERE restaurant_id = ? AND session_closed = 0 AND status != 'cancelled'
           GROUP BY table_number`
        ).all(rest.id);
        const alerts = db.prepare(
          `SELECT table_number, alert_type FROM service_alerts WHERE restaurant_id = ? AND status = 'open'`
        ).all(rest.id);
        const sumMap = Object.fromEntries(sums.map((s) => [s.table_number, s]));
        const alertSet = {};
        for (const a of alerts) {
          alertSet[a.table_number] = alertSet[a.table_number] || {};
          alertSet[a.table_number][a.alert_type] = true;
        }
        return json(res, 200, {
          restaurant: publicRestaurant(rest),
          tables: tables.map((t) => ({
            ...t,
            activeOrders: sumMap[t.number]?.orders || 0,
            activeTotal: Math.round(sumMap[t.number]?.total || 0),
            payPending: Boolean(sumMap[t.number]?.pay_pending),
            waiterCalling: Boolean(alertSet[t.number]?.waiter),
            billRequested: Boolean(alertSet[t.number]?.bill),
          })),
        });
      }

      // Guest: Table session (active orders, bill total, discounts, tip, UPI QR URI)
      const tableSessMatch = sub.match(/^\/table\/(\d+)\/session$/);
      if (method === 'GET' && tableSessMatch) {
        const tableNumber = Number(tableSessMatch[1]);
        const openOrders = hydrateOrders(
          db
            .prepare(
              `SELECT * FROM orders
               WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled'
               ORDER BY created_at ASC`
            )
            .all(rest.id, tableNumber)
        ).map((o) => hydrateOrderWithWindow(rest, o));
        // Also return recently closed receipts (last 1 hour) so guests can view/screenshot after paying!
        const recentClosed = hydrateOrders(
          db
            .prepare(
              `SELECT * FROM orders
               WHERE restaurant_id = ? AND table_number = ? AND session_closed = 1 AND status != 'cancelled' AND updated_at >= ?
               ORDER BY updated_at DESC LIMIT 6`
            )
            .all(rest.id, tableNumber, Date.now() - 3600_000)
        );
        const subtotal = openOrders.reduce((s, o) => s + o.subtotal, 0);
        const discount = openOrders.reduce((s, o) => s + (o.discount || 0), 0);
        const tax = openOrders.reduce((s, o) => s + o.tax, 0);
        const tip = openOrders.reduce((s, o) => s + (o.tip || 0), 0);
        const total = openOrders.reduce((s, o) => s + o.total, 0);
        const unpaidTotal = openOrders
          .filter((o) => o.payment_status !== 'paid')
          .reduce((s, o) => s + o.total, 0);
        const alerts = db
          .prepare(
            `SELECT * FROM service_alerts
             WHERE restaurant_id = ? AND table_number = ? AND (status = 'open' OR resolved_at >= ?)
             ORDER BY created_at DESC LIMIT 5`
          )
          .all(rest.id, tableNumber, Date.now() - 5 * 60_000);
        const tableRow = db.prepare('SELECT * FROM tables WHERE restaurant_id = ? AND number = ?').get(rest.id, tableNumber);
        const upiUri = unpaidTotal > 0 ? buildUpiUri(rest, unpaidTotal, `${rest.name} Table ${tableNumber}`) : '';
        return json(res, 200, {
          tableNumber,
          table: tableRow || null,
          orders: openOrders,
          recentClosed,
          kitchenEtaMins: estimateKitchenEta(rest.id, 8),
          summary: { subtotal, discount, tax, tip, total, unpaidTotal },
          alerts,
          upiUri,
          upiQrSvg: upiUri ? generateQRSvg(upiUri, { size: 220, margin: 3 }) : '',
        });
      }

      // Guest / Waiter POS: Place order (with modifiers, promo, tip, GST invoice no & ETA!)
      if (method === 'POST' && sub === '/orders') {
        const body = await readBody(req);
        const tableNumber = Number(body.table_number);
        if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 200) {
          return json(res, 400, { error: 'Valid table number is required.' });
        }
        const rawItems = Array.isArray(body.items) ? body.items : [];
        if (rawItems.length === 0) return json(res, 400, { error: 'Cart is empty.' });

        // Server-side idempotency guard (prevents duplicate kitchen tickets on double-tap / flaky 4G)
        const idemKey = String(body.idempotency_key || '').trim().slice(0, 80);
        if (idemKey) {
          const dup = db
            .prepare('SELECT * FROM orders WHERE restaurant_id = ? AND idempotency_key = ?')
            .get(rest.id, idemKey);
          if (dup) {
            return json(res, 200, { order: hydrateOrderWithWindow(rest, hydrateOrders([dup])[0]), duplicate: true });
          }
        }

        // Anti-fake-order protection: (1) Daily auto-rotating Table PIN + (2) GPS Geofence check
        const sourceCheck = body.source === 'waiter_pos' ? 'waiter_pos' : 'qr';
        if (sourceCheck === 'qr') {
          if (rest.geo_enabled && rest.geo_lat != null && rest.geo_lng != null) {
            const gLat = Number(body.guest_lat);
            const gLng = Number(body.guest_lng);
            if (!Number.isFinite(gLat) || !Number.isFinite(gLng)) {
              return json(res, 403, { error: 'Please allow location access to confirm you are inside the restaurant before ordering.' });
            }
            const toRad = (d) => (d * Math.PI) / 180;
            const dLat = toRad(gLat - Number(rest.geo_lat));
            const dLng = toRad(gLng - Number(rest.geo_lng));
            const a =
              Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(Number(rest.geo_lat))) * Math.cos(toRad(gLat)) * Math.sin(dLng / 2) ** 2;
            const distMeters = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            const maxMeters = Math.max(25, Number(rest.geo_radius_m) || 120);
            if (distMeters > maxMeters) {
              return json(res, 403, { error: `Order blocked: you appear to be ${Math.round(distMeters)}m away from the restaurant. Please order from your table.` });
            }
          }
          if (rest.table_pin_enabled) {
            const todayIso = new Date().toISOString().slice(0, 10);
            let activePin = String(rest.table_pin || '');
            if (rest.daily_pin_auto && rest.daily_pin_date !== todayIso) {
              activePin = String(1000 + crypto.randomInt(0, 9000));
              db.prepare('UPDATE restaurants SET table_pin = ?, daily_pin_date = ? WHERE id = ?').run(activePin, todayIso, rest.id);
              rest.table_pin = activePin;
              rest.daily_pin_date = todayIso;
            }
            const pin = String(body.table_pin || '').trim();
            if (pin !== activePin) {
              return json(res, 403, { error: 'Incorrect Table PIN. Ask your server for today’s 4-digit PIN.' });
            }
          }
        }

        const resolved = [];
        let maxPrep = 4;
        for (const ri of rawItems) {
          const itemId = Number(ri.menu_item_id);
          const qty = Math.floor(Number(ri.quantity));
          if (!itemId || qty < 1 || qty > 50) return json(res, 400, { error: 'Invalid item or quantity.' });
          const dish = db
            .prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?')
            .get(itemId, rest.id);
          if (!dish) return json(res, 404, { error: `Dish #${itemId} not found.` });
          if (!dish.is_available || dish.stock_qty <= 0) {
            return json(res, 409, { error: `"${dish.name}" just sold out. Please remove it from your cart.` });
          }
          const mods = resolveModifiers(dish, ri.modifiers);
          maxPrep = Math.max(maxPrep, Number(dish.prep_mins) || 8);
          resolved.push({
            menu_item_id: dish.id,
            name: dish.name,
            price: dish.price + mods.extra,
            unit_extra: mods.extra,
            modifiers_text: mods.text,
            quantity: qty,
            station: dish.station,
            note: String(ri.note || '').slice(0, 140),
          });
        }

        const subtotalBase = resolved.reduce((s, i) => s + i.price * i.quantity, 0);
        const orderMode = ['dine_in', 'takeaway', 'delivery'].includes(body.order_mode) ? body.order_mode : body.is_parcel ? 'takeaway' : 'dine_in';
        const isParcel = body.is_parcel || orderMode !== 'dine_in' ? 1 : 0;
        const deliveryAddress = orderMode === 'delivery' ? String(body.delivery_address || '').slice(0, 220) : '';
        const parcelFee = isParcel ? resolved.reduce((s, i) => s + i.quantity, 0) * (Number(rest.packing_fee) || 10) : 0;
        const subtotal = subtotalBase + parcelFee;
        const promoEval = evaluatePromo(rest.id, body.promo_code, subtotal);
        if (promoEval.error) return json(res, 400, { error: promoEval.error });
        const guestName = String(body.guest_name || '').slice(0, 80);
        const guestPhone = String(body.guest_phone || '').slice(0, 20);
        const cleanPhone = guestPhone.replace(/\D/g, '').slice(-10);

        // Server-validated Loyalty Point Redemption
        let loyaltyPointsUsed = 0;
        let loyaltyDiscount = 0;
        const wantRedeem = Math.max(0, Math.floor(Number(body.redeem_points) || 0));
        if (rest.loyalty_enabled && wantRedeem > 0 && cleanPhone.length === 10) {
          const wallet = db.prepare('SELECT * FROM loyalty_wallets WHERE restaurant_id = ? AND phone = ?').get(rest.id, cleanPhone);
          const maxBySubtotal = Math.floor((subtotal * 0.5) / (Number(rest.loyalty_point_value) || 1));
          const allowed = Math.min(wantRedeem, wallet?.points || 0, maxBySubtotal);
          if (allowed > 0) {
            loyaltyPointsUsed = allowed;
            loyaltyDiscount = Math.round(allowed * (Number(rest.loyalty_point_value) || 1));
          }
        }

        const discount = (promoEval.discount || 0) + loyaltyDiscount;
        const taxable = Math.max(0, subtotal - discount);
        const taxRate = rest.gst_enabled ? (Number(rest.cgst_pct) + Number(rest.sgst_pct)) / 100 : 0;
        const rawTax = taxable * taxRate;
        const tax = Math.round(rawTax);
        const tip = Math.max(0, Math.min(2000, Math.round(Number(body.tip) || 0)));
        const exactTotal = taxable + rawTax + tip;
        const total = Math.round(exactTotal);
        const roundOff = Number((total - exactTotal).toFixed(2));
        const earnDivisor = Math.max(1, Number(rest.loyalty_earn_per_inr) || 20);
        const loyaltyPointsEarned = rest.loyalty_enabled && cleanPhone.length === 10 ? Math.floor(total / earnDivisor) : 0;
        const now = Date.now();
        const code = createOrderCode(rest.id);
        const invoiceNo = createInvoiceNo(rest);
        const source = body.source === 'waiter_pos' ? 'waiter_pos' : 'qr';
        const partySize = Math.max(1, Math.min(20, Math.floor(Number(body.party_size) || 2)));
        const consent = body.whatsapp_consent && guestPhone ? 1 : 0;
        const servePref = String(body.serve_pref || '').slice(0, 60);
        const dietaryTags = Array.isArray(body.dietary_tags) ? body.dietary_tags.map((x) => String(x).slice(0, 30)).join(',') : String(body.dietary_tags || '').slice(0, 120);
        const priorRounds = db
          .prepare(`SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled'`)
          .get(rest.id, tableNumber).c;
        const roundNum = priorRounds + 1;

        let newOrderId;
        db.exec('BEGIN;');
        try {
          const info = db
            .prepare(
              `INSERT INTO orders
               (restaurant_id, order_code, invoice_no, table_number, source, party_size, guest_name, guest_phone, whatsapp_consent, status, payment_status, subtotal, promo_code, discount, tax, tip, round_off, total, notes, serve_pref, dietary_tags, is_parcel, order_mode, delivery_address, loyalty_points_used, loyalty_points_earned, round_num, idempotency_key, session_closed, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
            )
            .run(rest.id, code, invoiceNo, tableNumber, source, partySize, guestName, cleanPhone || guestPhone, consent, subtotal, promoEval.code || '', discount, tax, tip, roundOff, total, String(body.notes || '').slice(0, 200), servePref, dietaryTags, isParcel, orderMode, deliveryAddress, loyaltyPointsUsed, loyaltyPointsEarned, roundNum, idemKey, now, now);
          newOrderId = Number(info.lastInsertRowid);
          const insItem = db.prepare(
            `INSERT INTO order_items (order_id, menu_item_id, name, price, quantity, station, note, modifiers_text, unit_extra)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          const decStock = db.prepare(
            'UPDATE menu_items SET stock_qty = MAX(0, stock_qty - ?), is_available = CASE WHEN stock_qty - ? <= 0 THEN 0 ELSE is_available END WHERE id = ?'
          );
          for (const it of resolved) {
            insItem.run(newOrderId, it.menu_item_id, it.name, it.price, it.quantity, it.station, it.note, it.modifiers_text, it.unit_extra);
            decStock.run(it.quantity, it.quantity, it.menu_item_id);
          }
          // Update Loyalty Wallet atomically
          if (rest.loyalty_enabled && cleanPhone.length === 10) {
            db.prepare(
              `INSERT INTO loyalty_wallets (restaurant_id, phone, name, points, visits, total_spent, updated_at)
               VALUES (?, ?, ?, ?, 1, ?, ?)
               ON CONFLICT(restaurant_id, phone) DO UPDATE SET
                 name = CASE WHEN excluded.name != '' THEN excluded.name ELSE loyalty_wallets.name END,
                 points = MAX(0, loyalty_wallets.points - ? + ?),
                 visits = loyalty_wallets.visits + 1,
                 total_spent = loyalty_wallets.total_spent + ?,
                 updated_at = excluded.updated_at`
            ).run(rest.id, cleanPhone, guestName, Math.max(0, loyaltyPointsEarned - loyaltyPointsUsed), total, now, loyaltyPointsUsed, loyaltyPointsEarned, total);
          }
          db.prepare(
            'INSERT OR IGNORE INTO tables (restaurant_id, number, label, zone, seats, status, party_size) VALUES (?, ?, ?, ?, 4, ?, ?)'
          ).run(rest.id, tableNumber, `Table ${tableNumber}`, 'Main Hall', 'occupied', partySize);
          db.prepare('UPDATE tables SET party_size = ? WHERE restaurant_id = ? AND number = ?').run(partySize, rest.id, tableNumber);
          recomputeTableStatus(rest.id, tableNumber);
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }

        const order = hydrateOrderWithWindow(rest, hydrateOrders([db.prepare('SELECT * FROM orders WHERE id = ?').get(newOrderId)])[0]);
        order.eta_mins = estimateKitchenEta(rest.id, maxPrep);
        broadcast(rest.id, 'order_created', order);
        broadcast(rest.id, 'display_updated', { order_code: order.order_code, status: order.status });
        broadcast(rest.id, 'menu_updated', { reason: 'stock' });
        broadcast(rest.id, 'tables_updated', { tableNumber });

        if (rest.wa_auto_order_alert) {
          dispatchWhatsApp(db, {
            restaurant: rest,
            recipientType: 'owner',
            toPhone: rest.wa_owner_phone,
            messageType: 'new_order',
            bodyText: buildNewOrderMessage(rest, order, resolved),
            broadcast,
          }).catch(() => {});
        }
        // Automated Low-Stock Owner WhatsApp Alert
        for (const it of resolved) {
          const after = db.prepare('SELECT name, stock_qty FROM menu_items WHERE id = ?').get(it.menu_item_id);
          if (after && after.stock_qty <= 5) {
            dispatchWhatsApp(db, {
              restaurant: rest,
              recipientType: 'owner',
              toPhone: rest.wa_owner_phone,
              messageType: 'low_stock',
              bodyText: `Low stock alert at ${rest.name}\n${after.name}: only ${after.stock_qty} left${after.stock_qty === 0 ? ' (marked SOLD OUT on all menus)' : ''}.`,
              broadcast,
            }).catch(() => {});
          }
        }
        dispatchWebhook(db, { restaurant: rest, event: 'order.created', payload: order }).catch(() => {});

        return json(res, 201, { order });
      }

      // Guest: Mark UPI payment sent (with optional UTR / ref # -> awaits restaurant verification!)
      const markPaidMatch = sub.match(/^\/table\/(\d+)\/mark-paid-pending$/);
      if (method === 'POST' && markPaidMatch) {
        const tableNumber = Number(markPaidMatch[1]);
        const body = await readBody(req);
        const utr = String(body.utr || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 32);
        if (utr) {
          const dupUtr = db
            .prepare(`SELECT id, table_number FROM orders WHERE (upi_transaction_ref = ? OR upi_utr = ?) AND NOT (restaurant_id = ? AND table_number = ? AND session_closed = 0) LIMIT 1`)
            .get(utr, utr, rest.id, tableNumber);
          if (dupUtr) {
            return json(res, 409, { error: 'This UPI reference number was already used on another order. Please double-check the UTR in your payment app.' });
          }
        }
        const now = Date.now();
        try {
          db.prepare(
            `UPDATE orders SET payment_status = 'pending_verification', payment_method = 'upi', upi_utr = ?, upi_transaction_ref = CASE WHEN ? != '' THEN ? ELSE upi_transaction_ref END, version = COALESCE(version, 1) + 1, updated_at = ?
             WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND payment_status IN ('unpaid', 'rejected')`
          ).run(utr, utr, utr, now, rest.id, tableNumber);
        } catch (err) {
          if (String(err.message || '').includes('UNIQUE constraint')) {
            return json(res, 409, { error: 'This UPI reference number was already submitted. Please check your payment app or ask staff to verify.' });
          }
          throw err;
        }
        const due = db
          .prepare(`SELECT SUM(total) AS t FROM orders WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND payment_status = 'pending_verification'`)
          .get(rest.id, tableNumber)?.t || 0;
        const reason = `Verify UPI ₹${Math.round(due)}${utr ? ` • UTR: ${utr}` : ' • Check bank app'}`;
        const ins = db
          .prepare(
            `INSERT INTO service_alerts (restaurant_id, table_number, alert_type, reason, status, created_at)
             VALUES (?, ?, 'bill', ?, 'open', ?)`
          )
          .run(rest.id, tableNumber, reason, now);
        const alert = db.prepare('SELECT * FROM service_alerts WHERE id = ?').get(Number(ins.lastInsertRowid));
        recomputeTableStatus(rest.id, tableNumber);
        broadcast(rest.id, 'alert_created', alert);
        broadcast(rest.id, 'payment_pending', { table_number: tableNumber, amount: Math.round(due), utr });
        broadcast(rest.id, 'tables_updated', { tableNumber });
        return json(res, 200, { ok: true, alert, utr, amount: Math.round(due) });
      }

      // Restaurant Cashier/Owner: CONFIRM payment received -> sends live verified receipt to guest!
      const confirmPayMatch = sub.match(/^\/table\/(\d+)\/confirm-payment$/);
      if (method === 'POST' && confirmPayMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const tableNumber = Number(confirmPayMatch[1]);
        const body = await readBody(req);
        const payMethod = ['upi', 'cash', 'card', 'online'].includes(body.payment_method) ? body.payment_method : 'upi';
        const now = Date.now();
        const openOrders = db
          .prepare(`SELECT * FROM orders WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled'`)
          .all(rest.id, tableNumber);
        const totalPaid = Math.round(openOrders.reduce((s, o) => s + o.total, 0));
        const inv = openOrders[0]?.invoice_no || `INV-T${tableNumber}`;
        const utr = openOrders.find((o) => o.upi_utr)?.upi_utr || '';
        const guestPhone = openOrders.find((o) => o.whatsapp_consent && o.guest_phone)?.guest_phone || '';

        db.prepare(
          `UPDATE orders SET payment_status = 'paid', payment_method = ?, payment_verified_at = ?, payment_verified_by = ?, session_closed = 1, status = CASE WHEN status = 'cancelled' THEN 'cancelled' ELSE 'served' END, updated_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled'`
        ).run(payMethod, now, auth.user.name, now, rest.id, tableNumber);
        db.prepare(
          `UPDATE service_alerts SET status = 'acknowledged', resolved_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND alert_type = 'bill' AND status = 'open'`
        ).run(now, rest.id, tableNumber);
        db.prepare('UPDATE tables SET needs_cleaning = 1 WHERE restaurant_id = ? AND number = ?').run(rest.id, tableNumber);
        recomputeTableStatus(rest.id, tableNumber);

        const payload = {
          table_number: tableNumber,
          amount: totalPaid,
          payment_method: payMethod,
          invoice_no: inv,
          utr,
          verified_by: auth.user.name,
          verified_at: now,
        };
        broadcast(rest.id, 'payment_confirmed', payload);
        broadcast(rest.id, 'tables_updated', { tableNumber });
        broadcast(rest.id, 'order_updated', { table_number: tableNumber, settled: true });

        // Send WhatsApp receipt only if guest opted in!
        if (guestPhone) {
          dispatchWhatsApp(db, {
            restaurant: rest,
            recipientType: 'guest',
            toPhone: guestPhone,
            messageType: 'payment_receipt',
            bodyText: `Payment confirmed at ${rest.name}!\nAmount: ₹${totalPaid.toLocaleString('en-IN')} (${payMethod.toUpperCase()})\nInvoice: ${inv}\nThank you for dining with us!`,
            consentVerified: true,
            broadcast,
          }).catch(() => {});
        }
        return json(res, 200, { ok: true, confirmation: payload });
      }

      // Restaurant Cashier/Owner: REJECT unreceived UPI payment -> notifies guest immediately!
      const rejectPayMatch = sub.match(/^\/table\/(\d+)\/reject-payment$/);
      if (method === 'POST' && rejectPayMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const tableNumber = Number(rejectPayMatch[1]);
        const body = await readBody(req);
        const reason = String(body.reason || 'Payment not received yet in restaurant bank account. Please verify or pay at counter.').slice(0, 180);
        const now = Date.now();
        db.prepare(
          `UPDATE orders SET payment_status = 'rejected', updated_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND payment_status = 'pending_verification'`
        ).run(now, rest.id, tableNumber);
        db.prepare(
          `UPDATE service_alerts SET status = 'acknowledged', resolved_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND alert_type = 'bill' AND status = 'open'`
        ).run(now, rest.id, tableNumber);
        recomputeTableStatus(rest.id, tableNumber);
        broadcast(rest.id, 'payment_rejected', { table_number: tableNumber, reason });
        broadcast(rest.id, 'tables_updated', { tableNumber });
        return json(res, 200, { ok: true });
      }

      // ---------- 120-SECOND GUEST ORDER MODIFY / CANCEL GRACE WINDOW ----------
      const modifyMatch = sub.match(/^\/orders\/(\d+)\/modify$/);
      if (method === 'PATCH' && modifyMatch) {
        const oid = Number(modifyMatch[1]);
        const order = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(oid, rest.id);
        if (!order) return json(res, 404, { error: 'Order not found.' });
        const winMs = (Number(rest.edit_window_sec) || 120) * 1000;
        if (order.status !== 'new') {
          return json(res, 409, { error: 'Chef has already started cooking. Tap Call Waiter for urgent changes.' });
        }
        if (Date.now() > order.created_at + winMs) {
          return json(res, 409, { error: 'The 120-second edit window has ended. Tap Call Waiter to adjust.' });
        }
        const b = await readBody(req);
        const edits = Array.isArray(b.items) ? b.items : [];
        if (!edits.length) return json(res, 400, { error: 'Order must keep at least 1 item (or tap Cancel Order).' });

        db.exec('BEGIN;');
        try {
          let newSub = 0;
          const keepIds = [];
          for (const ed of edits) {
            const row = db.prepare('SELECT * FROM order_items WHERE id = ? AND order_id = ?').get(Number(ed.id), oid);
            if (!row) continue;
            const newQty = Math.max(0, Math.min(50, Math.floor(Number(ed.quantity))));
            const delta = newQty - row.quantity;
            if (newQty === 0) {
              if (row.menu_item_id) {
                db.prepare('UPDATE menu_items SET stock_qty = stock_qty + ?, is_available = 1 WHERE id = ?').run(row.quantity, row.menu_item_id);
              }
              db.prepare('DELETE FROM order_items WHERE id = ?').run(row.id);
            } else {
              if (delta !== 0 && row.menu_item_id) {
                db.prepare('UPDATE menu_items SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?').run(delta, row.menu_item_id);
              }
              db.prepare('UPDATE order_items SET quantity = ?, note = ? WHERE id = ?').run(
                newQty,
                ed.note !== undefined ? String(ed.note).slice(0, 140) : row.note,
                row.id
              );
              newSub += row.price * newQty;
              keepIds.push(row.id);
            }
          }
          if (!keepIds.length) {
            db.exec('ROLLBACK;');
            return json(res, 400, { error: 'Use Cancel Order to remove all items.' });
          }
          const parcelFee = order.is_parcel ? db.prepare('SELECT SUM(quantity) AS q FROM order_items WHERE order_id = ?').get(oid).q * (Number(rest.packing_fee) || 10) : 0;
          const subtotal = newSub + parcelFee;
          const promoEv = evaluatePromo(rest.id, order.promo_code, subtotal);
          const discount = promoEv.error ? 0 : promoEv.discount || 0;
          const taxable = Math.max(0, subtotal - discount);
          const taxRate = rest.gst_enabled ? (Number(rest.cgst_pct) + Number(rest.sgst_pct)) / 100 : 0;
          const tax = Math.round(taxable * taxRate);
          const total = Math.round(taxable + tax + (order.tip || 0));
          const now = Date.now();
          db.prepare(
            'UPDATE orders SET subtotal = ?, discount = ?, tax = ?, total = ?, notes = ?, modified_at = ?, updated_at = ? WHERE id = ?'
          ).run(subtotal, discount, tax, total, b.notes !== undefined ? String(b.notes).slice(0, 200) : order.notes, now, now, oid);
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        const updated = hydrateOrderWithWindow(rest, hydrateOrders([db.prepare('SELECT * FROM orders WHERE id = ?').get(oid)])[0]);
        broadcast(rest.id, 'order_modified', updated);
        broadcast(rest.id, 'menu_updated', { reason: 'stock' });
        return json(res, 200, { order: updated });
      }

      const guestCancelMatch = sub.match(/^\/orders\/(\d+)\/guest-cancel$/);
      if (method === 'POST' && guestCancelMatch) {
        const oid = Number(guestCancelMatch[1]);
        const order = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(oid, rest.id);
        if (!order) return json(res, 404, { error: 'Order not found.' });
        const winMs = (Number(rest.edit_window_sec) || 120) * 1000;
        if (order.status !== 'new' || Date.now() > order.created_at + winMs) {
          return json(res, 409, { error: 'Cancel window closed. Please tap Call Waiter for help.' });
        }
        const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(oid);
        db.exec('BEGIN;');
        try {
          for (const it of items) {
            if (it.menu_item_id) {
              db.prepare('UPDATE menu_items SET stock_qty = stock_qty + ?, is_available = 1 WHERE id = ?').run(it.quantity, it.menu_item_id);
            }
          }
          db.prepare(
            "UPDATE orders SET status = 'cancelled', void_reason = 'Cancelled by guest inside 120s window', session_closed = 1, updated_at = ? WHERE id = ?"
          ).run(Date.now(), oid);
          recomputeTableStatus(rest.id, order.table_number);
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        broadcast(rest.id, 'order_updated', { id: oid, status: 'cancelled', table_number: order.table_number });
        broadcast(rest.id, 'tables_updated', { tableNumber: order.table_number });
        broadcast(rest.id, 'menu_updated', { reason: 'stock' });
        return json(res, 200, { ok: true });
      }

      // Per-item KDS ready checkbox
      const itemReadyMatch = sub.match(/^\/order-items\/(\d+)\/toggle$/);
      if (method === 'PATCH' && itemReadyMatch) {
        const itemId = Number(itemReadyMatch[1]);
        const row = db
          .prepare(`SELECT oi.*, o.restaurant_id, o.table_number FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ?`)
          .get(itemId);
        if (!row || row.restaurant_id !== rest.id) return json(res, 404, { error: 'Item not found.' });
        const next = row.is_ready ? 0 : 1;
        db.prepare('UPDATE order_items SET is_ready = ? WHERE id = ?').run(next, itemId);
        broadcast(rest.id, 'order_updated', { id: row.order_id, table_number: row.table_number });
        return json(res, 200, { ok: true, is_ready: Boolean(next) });
      }

      // Table cleaning workflow (Bill settled -> Needs Cleaning -> Free!)
      const cleanMatch = sub.match(/^\/table\/(\d+)\/mark-clean$/);
      if (method === 'POST' && cleanMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const tbl = Number(cleanMatch[1]);
        db.prepare("UPDATE tables SET needs_cleaning = 0, status = 'free', opened_at = NULL WHERE restaurant_id = ? AND number = ?").run(rest.id, tbl);
        broadcast(rest.id, 'tables_updated', { tableNumber: tbl });
        return json(res, 200, { ok: true });
      }

      // ---------- Guest: Call Waiter / Request Bill (Playbook Job #4, p.6) ----------
      if (method === 'POST' && sub === '/alerts') {
        const body = await readBody(req);
        const tableNumber = Number(body.table_number);
        const alertType = body.alert_type === 'bill' ? 'bill' : 'waiter';
        const reason = String(body.reason || (alertType === 'bill' ? 'Requested bill' : 'Called waiter')).slice(0, 120);
        if (!tableNumber || tableNumber < 1) return json(res, 400, { error: 'Valid table number required.' });
        const ins = db
          .prepare(
            `INSERT INTO service_alerts (restaurant_id, table_number, alert_type, reason, status, created_at)
             VALUES (?, ?, ?, ?, 'open', ?)`
          )
          .run(rest.id, tableNumber, alertType, reason, Date.now());
        const alert = db.prepare('SELECT * FROM service_alerts WHERE id = ?').get(Number(ins.lastInsertRowid));
        recomputeTableStatus(rest.id, tableNumber);
        broadcast(rest.id, 'alert_created', alert);
        broadcast(rest.id, 'tables_updated', { tableNumber });
        dispatchWebhook(db, {
          restaurant: rest,
          event: alertType === 'bill' ? 'table.bill_requested' : 'waiter.called',
          payload: alert,
        }).catch(() => {});
        return json(res, 201, { alert });
      }

      // Guest: Submit Review + Optional Consented WhatsApp Follow-up (Playbook Job #8, p.13-14)
      if (method === 'POST' && sub === '/reviews') {
        const body = await readBody(req);
        const rating = Math.floor(Number(body.rating));
        if (rating < 1 || rating > 5) return json(res, 400, { error: 'Rating must be between 1 and 5.' });
        const guestPhone = String(body.guest_phone || '').slice(0, 20);
        const consent = Boolean(body.whatsapp_consent && guestPhone.replace(/\D/g, '').length >= 10);
        const now = Date.now();
        const ins = db
          .prepare(
            `INSERT INTO reviews
             (restaurant_id, table_number, order_id, rating, tags, comment, guest_name, guest_phone, whatsapp_consent, consent_timestamp, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            rest.id,
            body.table_number ? Number(body.table_number) : null,
            body.order_id ? Number(body.order_id) : null,
            rating,
            Array.isArray(body.tags) ? body.tags.join(',') : String(body.tags || ''),
            String(body.comment || '').slice(0, 500),
            String(body.guest_name || '').slice(0, 80),
            guestPhone,
            consent ? 1 : 0,
            consent ? now : null,
            now
          );
        const review = db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(ins.lastInsertRowid));
        broadcast(rest.id, 'review_created', review);
        dispatchWebhook(db, { restaurant: rest, event: 'review.submitted', payload: review }).catch(() => {});

        if (consent && rest.wa_auto_review_request) {
          const baseUrl = getPrimaryBaseUrl(PORT);
          const link = `${baseUrl}/r/${rest.slug}/table/${body.table_number || 1}#review`;
          dispatchWhatsApp(db, {
            restaurant: rest,
            recipientType: 'guest',
            toPhone: guestPhone,
            messageType: 'review_request',
            bodyText: buildReviewMessage(rest, link),
            consentVerified: true,
            broadcast,
          }).catch(() => {});
        }
        return json(res, 201, { review });
      }

      // ---------- Kitchen Display API (public for demo ease on tablet OR authenticated) ----------
      if (method === 'GET' && sub === '/kitchen') {
        const orders = hydrateOrders(
          db
            .prepare(
              `SELECT * FROM orders
               WHERE restaurant_id = ? AND status IN ('new', 'cooking', 'ready')
               ORDER BY created_at ASC`
            )
            .all(rest.id)
        ).map((o) => hydrateOrderWithWindow(rest, o));
        const recentServed = hydrateOrders(
          db
            .prepare(
              `SELECT * FROM orders
               WHERE restaurant_id = ? AND status = 'served' AND updated_at >= ?
               ORDER BY updated_at DESC LIMIT 8`
            )
            .all(rest.id, Date.now() - 2 * 3600_000)
        );
        const alerts = db
          .prepare(
            `SELECT * FROM service_alerts
             WHERE restaurant_id = ? AND status = 'open'
             ORDER BY created_at DESC`
          )
          .all(rest.id);
        return json(res, 200, {
          restaurant: publicRestaurant(rest),
          orders,
          recentServed,
          alerts,
        });
      }

      // Kitchen: Update order status (supports recall + auto WhatsApp "Order Ready" notification!)
      const statusMatch = sub.match(/^\/orders\/(\d+)\/status$/);
      if (method === 'PATCH' && statusMatch) {
        const oid = Number(statusMatch[1]);
        const body = await readBody(req);
        const allowed = ['new', 'cooking', 'ready', 'served', 'cancelled'];
        if (!allowed.includes(body.status)) return json(res, 400, { error: 'Invalid status.' });
        const existing = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(oid, rest.id);
        if (!existing) return json(res, 404, { error: 'Order not found.' });

        // Protect guest's 120s edit/cancel window: block starting cooking on fresh QR orders until window expires
        const winMs = (Number(rest.edit_window_sec) || 120) * 1000;
        const editableUntil = existing.created_at + winMs;
        const msLeft = editableUntil - Date.now();
        if (existing.source !== 'waiter_pos' && existing.status === 'new' && body.status === 'cooking' && msLeft > 0) {
          const retryAfterSec = Math.ceil(msLeft / 1000);
          return json(res, 409, {
            error: `Guest edit window active — wait ${retryAfterSec}s before starting cooking.`,
            retry_after_sec: retryAfterSec,
            editable_until: editableUntil,
          });
        }

        // Optimistic locking: prevent silent overwrites when two users edit the same order simultaneously
        if (body.version !== undefined && Number(body.version) !== Number(existing.version || 1)) {
          return json(res, 409, {
            error: 'Order was updated by someone else. Please refresh and try again.',
            current_version: Number(existing.version || 1),
          });
        }

        const updRes = db
          .prepare('UPDATE orders SET status = ?, version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND COALESCE(version, 1) = ?')
          .run(body.status, Date.now(), oid, Number(existing.version || 1));
        if (updRes.changes === 0) {
          return json(res, 409, { error: 'Concurrent order update conflict. Please retry.' });
        }
        recomputeTableStatus(rest.id, existing.table_number);
        const updated = hydrateOrderWithWindow(rest, hydrateOrders([db.prepare('SELECT * FROM orders WHERE id = ?').get(oid)])[0]);
        broadcast(rest.id, 'order_updated', updated);
        broadcast(rest.id, 'display_updated', { order_code: updated.order_code, status: updated.status });
        broadcast(rest.id, 'tables_updated', { tableNumber: existing.table_number });

        // Automation: auto-dispatch "Order Ready" WhatsApp log (strictly consent-verified for guests!)
        let waReadyUrl = '';
        if (body.status === 'ready') {
          const readyMsg = `Hi${updated.guest_name ? ` ${updated.guest_name}` : ''}! Your order ${updated.order_code} at ${rest.name} (Table ${updated.table_number}) is READY!`;
          const cleanPhone = String(updated.guest_phone || '').replace(/\D/g, '').slice(-10);
          if (cleanPhone.length === 10) {
            waReadyUrl = `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(readyMsg)}`;
          }
          if (updated.whatsapp_consent && cleanPhone.length === 10) {
            dispatchWhatsApp(db, {
              restaurant: rest,
              recipientType: 'guest',
              toPhone: cleanPhone,
              messageType: 'order_ready',
              bodyText: readyMsg,
              consentVerified: true,
              broadcast,
            }).catch(() => {});
          }
        }
        dispatchWebhook(db, { restaurant: rest, event: 'order.updated', payload: updated }).catch(() => {});
        return json(res, 200, { order: updated, waReadyUrl });
      }

      // Public Automation Flow Snapshot (live 5-step pipeline for /{rest}/automation)
      if (method === 'GET' && sub === '/automation-stats') {
        const sinceToday = startOfDayMs();
        const tablesCount = db.prepare('SELECT COUNT(*) AS c FROM tables WHERE restaurant_id = ?').get(rest.id).c;
        const menuCount = db.prepare('SELECT COUNT(*) AS c FROM menu_items WHERE restaurant_id = ?').get(rest.id).c;
        const totalOrders = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND status != 'cancelled'").get(rest.id).c;
        const todayOrders = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status != 'cancelled'").get(rest.id, sinceToday).c;
        const liveKitchen = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND status IN ('new', 'cooking', 'ready')").get(rest.id).c;
        const pendingVerify = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND session_closed = 0 AND payment_status = 'pending_verification'").get(rest.id).c;
        const waLogs = db.prepare('SELECT * FROM whatsapp_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 20').all(rest.id);
        const recentOrders = hydrateOrders(
          db.prepare("SELECT * FROM orders WHERE restaurant_id = ? AND status != 'cancelled' ORDER BY created_at DESC LIMIT 8").all(rest.id)
        );
        const reviewsCount = db.prepare('SELECT COUNT(*) AS c FROM reviews WHERE restaurant_id = ?').get(rest.id).c;
        return json(res, 200, {
          restaurant: publicRestaurant(rest),
          counts: { tablesCount, menuCount, totalOrders, todayOrders, liveKitchen, pendingVerify, waSent: waLogs.length, reviewsCount },
          recentOrders,
          waLogs,
        });
      }

      // Kitchen / Counter: Acknowledge alert
      const ackMatch = sub.match(/^\/alerts\/(\d+)\/ack$/);
      if (method === 'PATCH' && ackMatch) {
        const aid = Number(ackMatch[1]);
        const existing = db.prepare('SELECT * FROM service_alerts WHERE id = ? AND restaurant_id = ?').get(aid, rest.id);
        if (!existing) return json(res, 404, { error: 'Alert not found.' });
        db.prepare('UPDATE service_alerts SET status = ?, resolved_at = ? WHERE id = ?').run(
          'acknowledged',
          Date.now(),
          aid
        );
        recomputeTableStatus(rest.id, existing.table_number);
        broadcast(rest.id, 'alert_resolved', { id: aid, table_number: existing.table_number });
        broadcast(rest.id, 'tables_updated', { tableNumber: existing.table_number });
        return json(res, 200, { ok: true });
      }

      // Public read for live demo 4-screen console dashboard preview
      if (method === 'GET' && sub === '/live-snapshot') {
        const stats = computeStats(rest.id, startOfDayMs());
        const waLogs = db
          .prepare('SELECT * FROM whatsapp_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 8')
          .all(rest.id);
        return json(res, 200, { stats, waLogs });
      }

      // ---------- New Commercial APIs: Single Order, Void, Transfer, Promos, Z-Report, Rush Sim & Pitch Rebrand ----------
      const singleOrderMatch = sub.match(/^\/orders\/(\d+)$/);
      if (method === 'GET' && singleOrderMatch) {
        const order = hydrateOrders(
          db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').all(Number(singleOrderMatch[1]), rest.id)
        )[0];
        if (!order) return json(res, 404, { error: 'Order not found.' });
        return json(res, 200, { restaurant: publicRestaurant(rest), order });
      }

      const voidMatch = sub.match(/^\/orders\/(\d+)\/void$/);
      if (method === 'POST' && voidMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const oid = Number(voidMatch[1]);
        const body = await readBody(req);
        const reason = String(body.reason || 'Guest changed mind').slice(0, 140);
        const existing = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(oid, rest.id);
        if (!existing) return json(res, 404, { error: 'Order not found.' });
        db.prepare(
          `UPDATE orders SET status = 'cancelled', void_reason = ?, session_closed = 1, updated_at = ? WHERE id = ?`
        ).run(reason, Date.now(), oid);
        recomputeTableStatus(rest.id, existing.table_number);
        broadcast(rest.id, 'order_updated', { id: oid, status: 'cancelled', table_number: existing.table_number });
        broadcast(rest.id, 'tables_updated', { tableNumber: existing.table_number });
        return json(res, 200, { ok: true });
      }

      const transferMatch = sub.match(/^\/table\/(\d+)\/transfer$/);
      if (method === 'POST' && transferMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const fromTbl = Number(transferMatch[1]);
        const body = await readBody(req);
        const toTbl = Number(body.to_table);
        if (!Number.isInteger(toTbl) || toTbl < 1 || toTbl === fromTbl) {
          return json(res, 400, { error: 'Choose a valid destination table.' });
        }
        db.prepare(
          `UPDATE orders SET table_number = ?, updated_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled'`
        ).run(toTbl, Date.now(), rest.id, fromTbl);
        db.prepare(
          `UPDATE service_alerts SET table_number = ? WHERE restaurant_id = ? AND table_number = ? AND status = 'open'`
        ).run(toTbl, rest.id, fromTbl);
        recomputeTableStatus(rest.id, fromTbl);
        recomputeTableStatus(rest.id, toTbl);
        broadcast(rest.id, 'tables_updated', { fromTbl, toTbl });
        broadcast(rest.id, 'order_updated', { transferred: true, table_number: toTbl });
        return json(res, 200, { ok: true, fromTbl, toTbl });
      }

      // Promos CRUD
      if (method === 'GET' && sub === '/promos') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const promos = db.prepare('SELECT * FROM promos WHERE restaurant_id = ? ORDER BY id DESC').all(rest.id);
        return json(res, 200, { promos });
      }
      if (method === 'POST' && sub === '/promos') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const b = await readBody(req);
        const code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) return json(res, 400, { error: 'Valid promo code required.' });
        db.prepare(
          `INSERT INTO promos (restaurant_id, code, label, type, value, min_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`
        ).run(rest.id, code, String(b.label || `${code} offer`), b.type === 'percent' ? 'percent' : 'flat', Number(b.value) || 10, Number(b.min_order) || 0);
        return json(res, 201, { ok: true });
      }
      const promoDelMatch = sub.match(/^\/promos\/(\d+)$/);
      if (method === 'DELETE' && promoDelMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        db.prepare('DELETE FROM promos WHERE id = ? AND restaurant_id = ?').run(Number(promoDelMatch[1]), rest.id);
        return json(res, 200, { ok: true });
      }

      // Nightly Z-Report / Cash Drawer Reconciliation
      if (method === 'GET' && sub === '/z-report') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const since = startOfDayMs();
        const stats = computeStats(rest.id, since);
        const voided = db
          .prepare(
            `SELECT order_code, table_number, total, void_reason, updated_at
             FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status = 'cancelled'`
          )
          .all(rest.id, since);
        const history = db
          .prepare('SELECT * FROM day_closes WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 10')
          .all(rest.id);
        return json(res, 200, { restaurant: publicRestaurant(rest), stats, voided, history });
      }

      if (method === 'POST' && sub === '/z-report/close') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const b = await readBody(req);
        const since = startOfDayMs();
        const stats = computeStats(rest.id, since);
        const voidedCount = db
          .prepare(`SELECT COUNT(*) AS c FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status = 'cancelled'`)
          .get(rest.id, since).c;
        const openingFloat = Number(b.opening_float) || 0;
        const expectedCash = Math.round(openingFloat + (stats.paySplit.cash || 0));
        const actualCash = Math.round(Number(b.actual_cash) || 0);
        const variance = actualCash - expectedCash;
        db.prepare(
          `INSERT INTO day_closes
           (restaurant_id, close_date, opening_float, expected_cash, actual_cash, variance, total_sales, orders_count, voided_count, upi_total, card_total, cash_total, notes, closed_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          rest.id,
          new Date().toISOString().slice(0, 10),
          openingFloat,
          expectedCash,
          actualCash,
          variance,
          stats.totalSales,
          stats.ordersCount,
          voidedCount,
          Math.round(stats.paySplit.upi || 0),
          Math.round(stats.paySplit.card || 0),
          Math.round(stats.paySplit.cash || 0),
          String(b.notes || ''),
          auth.user.name,
          Date.now()
        );
        const msg = buildDailySummaryMessage(rest, stats) + `\nCash drawer variance: ₹${variance >= 0 ? '+' : ''}${variance}`;
        await dispatchWhatsApp(db, {
          restaurant: rest,
          recipientType: 'owner',
          toPhone: rest.wa_owner_phone,
          messageType: 'daily_summary',
          bodyText: msg,
          broadcast,
        });
        return json(res, 201, { ok: true, variance, expectedCash });
      }

      // ---------- Real Razorpay Online Payment & Verified Webhook Endpoints ----------
      if (method === 'POST' && sub === '/payments/create-order') {
        const body = await readBody(req);
        const tableNumber = Number(body.table_number);
        const open = db
          .prepare(
            `SELECT SUM(total) AS due FROM orders
             WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0 AND status != 'cancelled' AND payment_status != 'paid'`
          )
          .get(rest.id, tableNumber);
        const amount = Number(open?.due || 0);
        if (amount <= 0) return json(res, 400, { error: 'No unpaid balance on this table.' });
        const keyId = rest.payment_online_key_id || process.env.RAZORPAY_KEY_ID;
        const keySecret = rest.payment_online_key_secret || process.env.RAZORPAY_KEY_SECRET;
        const rzpOrder = await createRazorpayOrder({
          keyId,
          keySecret,
          amountInr: amount,
          receipt: `${rest.slug}-T${tableNumber}-${Date.now()}`,
          notes: { restaurant: rest.name, table: String(tableNumber) },
        });
        return json(res, 201, { orderId: rzpOrder.id, amount: rzpOrder.amount, currency: rzpOrder.currency, keyId });
      }

      if (method === 'POST' && sub === '/payments/verify') {
        const b = await readBody(req);
        const keySecret = rest.payment_online_key_secret || process.env.RAZORPAY_KEY_SECRET;
        const valid = verifyRazorpaySignature({
          orderId: b.razorpay_order_id,
          paymentId: b.razorpay_payment_id,
          signature: b.razorpay_signature,
          keySecret,
        });
        if (!valid) return json(res, 400, { error: 'Invalid payment signature.' });
        const tbl = Number(b.table_number);
        db.prepare(
          `UPDATE orders SET payment_status = 'paid', payment_method = 'online', session_closed = 1, updated_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0`
        ).run(Date.now(), rest.id, tbl);
        recomputeTableStatus(rest.id, tbl);
        broadcast(rest.id, 'tables_updated', { tableNumber: tbl });
        return json(res, 200, { ok: true, verified: true });
      }

      if (method === 'POST' && sub === '/payments/razorpay/webhook') {
        const rawChunks = [];
        for await (const chunk of req) rawChunks.push(chunk);
        const rawBody = Buffer.concat(rawChunks).toString('utf8');
        const sig = String(req.headers['x-razorpay-signature'] || '');
        const secret = rest.payment_webhook_secret || process.env.RAZORPAY_WEBHOOK_SECRET;
        if (!verifyRazorpayWebhook(rawBody, sig, secret)) {
          return json(res, 400, { error: 'Invalid webhook signature.' });
        }
        const ev = JSON.parse(rawBody || '{}');
        if (ev.event === 'payment.captured') {
          const tblNote = ev.payload?.payment?.entity?.notes?.table;
          if (tblNote) {
            const tbl = Number(tblNote);
            db.prepare(
              `UPDATE orders SET payment_status = 'paid', payment_method = 'online', updated_at = ?
               WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0`
            ).run(Date.now(), rest.id, tbl);
            recomputeTableStatus(rest.id, tbl);
            broadcast(rest.id, 'tables_updated', { tableNumber: tbl });
          }
        }
        return json(res, 200, { received: true });
      }

      // ---------- Team / Staff Management (Owner only) ----------
      if (method === 'GET' && sub === '/users') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const users = db
          .prepare('SELECT id, email, name, role, is_default_password, created_at FROM users WHERE restaurant_id = ? ORDER BY id ASC')
          .all(rest.id);
        return json(res, 200, { users, tablePin: rest.table_pin, tablePinEnabled: Boolean(rest.table_pin_enabled) });
      }
      if (method === 'POST' && sub === '/users') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const b = await readBody(req);
        const email = String(b.email || '').trim().toLowerCase();
        const name = String(b.name || '').trim();
        const role = b.role === 'owner' ? 'owner' : 'staff';
        const password = String(b.password || '');
        if (!email.includes('@') || !name || password.length < 8) {
          return json(res, 400, { error: 'Valid name, email, and 8+ character password are required.' });
        }
        const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
        if (exists) return json(res, 409, { error: 'A staff account with that email already exists.' });
        const info = db
          .prepare(
            `INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)`
          )
          .run(rest.id, email, name, role, hashPassword(password), Date.now());
        return json(res, 201, {
          user: db.prepare('SELECT id, email, name, role, created_at FROM users WHERE id = ?').get(Number(info.lastInsertRowid)),
        });
      }
      const userDelMatch = sub.match(/^\/users\/(\d+)$/);
      if (method === 'DELETE' && userDelMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const uid = Number(userDelMatch[1]);
        if (uid === auth.user.id) return json(res, 400, { error: 'You cannot delete your own active account.' });
        db.prepare('DELETE FROM users WHERE id = ? AND restaurant_id = ?').run(uid, rest.id);
        return json(res, 200, { ok: true });
      }
      if (method === 'POST' && sub === '/tables/rotate-pin') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const pin = String(crypto.randomInt(1000, 9999));
        db.prepare('UPDATE restaurants SET table_pin = ? WHERE id = ?').run(pin, rest.id);
        broadcast(rest.id, 'tables_updated', { pinRotated: true });
        return json(res, 200, { table_pin: pin });
      }

      // ---------- Public API: TV Order Pickup Board (/display) ----------
      if (method === 'GET' && sub === '/display') {
        const preparing = db
          .prepare(
            `SELECT id, order_code, table_number, order_mode, guest_name, status, created_at, updated_at
             FROM orders WHERE restaurant_id = ? AND status IN ('new', 'cooking') ORDER BY created_at ASC LIMIT 24`
          )
          .all(rest.id);
        const ready = db
          .prepare(
            `SELECT id, order_code, table_number, order_mode, guest_name, status, created_at, updated_at
             FROM orders WHERE restaurant_id = ? AND status = 'ready' ORDER BY updated_at DESC LIMIT 24`
          )
          .all(rest.id);
        return json(res, 200, { restaurant: publicRestaurant(rest), preparing, ready, serverTime: Date.now() });
      }

      // ---------- Guest Loyalty Wallet Lookup ----------
      if (method === 'GET' && sub === '/loyalty') {
        const phone = String(url.searchParams.get('phone') || '').replace(/\D/g, '').slice(-10);
        if (phone.length < 10) return json(res, 400, { error: 'Enter a valid 10-digit mobile number.' });
        const wallet = db.prepare('SELECT * FROM loyalty_wallets WHERE restaurant_id = ? AND phone = ?').get(rest.id, phone);
        return json(res, 200, {
          wallet: wallet || { phone, name: '', points: 0, visits: 0, total_spent: 0 },
          earnPerInr: Number(rest.loyalty_earn_per_inr) || 20,
          pointValue: Number(rest.loyalty_point_value) || 1,
        });
      }

      // ---------- Reservations & Walk-In Waitlist Queue ----------
      if (method === 'GET' && sub === '/reservations') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const rows = db.prepare('SELECT * FROM reservations WHERE restaurant_id = ? ORDER BY slot_time ASC, id DESC LIMIT 100').all(rest.id);
        return json(res, 200, { reservations: rows });
      }
      if (method === 'POST' && sub === '/reservations') {
        const b = await readBody(req);
        const name = String(b.guest_name || '').trim().slice(0, 80);
        const slot = String(b.slot_time || '').trim().slice(0, 40);
        if (!name || !slot) return json(res, 400, { error: 'Guest name and time slot are required.' });
        const party = Math.max(1, Math.min(24, Number(b.party_size) || 2));
        const tableNum = b.table_number ? Number(b.table_number) : null;
        const bookingSlot = String(b.booking_slot || slot).trim().toLowerCase().replace(/\s+/g, 'T').slice(0, 40);
        let info;
        try {
          info = db
            .prepare(
              `INSERT INTO reservations (restaurant_id, guest_name, guest_phone, party_size, table_number, slot_time, booking_slot, status, note, version, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, 1, ?)`
            )
            .run(rest.id, name, String(b.guest_phone || '').slice(0, 20), party, tableNum, slot, bookingSlot, String(b.note || '').slice(0, 180), Date.now());
        } catch (err) {
          if (String(err.message || '').includes('UNIQUE constraint')) {
            return json(res, 409, { error: 'This table is already booked for that time slot. Please choose another table or time.' });
          }
          throw err;
        }
        const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(Number(info.lastInsertRowid));
        broadcast(rest.id, 'bookings_updated', { type: 'reservation', row });
        return json(res, 201, { reservation: row });
      }
      const resPatch = sub.match(/^\/reservations\/(\d+)$/);
      if (method === 'PATCH' && resPatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const b = await readBody(req);
        const resId = Number(resPatch[1]);
        const existingRes = db.prepare('SELECT * FROM reservations WHERE id = ? AND restaurant_id = ?').get(resId, rest.id);
        if (!existingRes) return json(res, 404, { error: 'Booking not found.' });
        if (b.version !== undefined && Number(b.version) !== Number(existingRes.version || 1)) {
          return json(res, 409, {
            error: 'This booking was updated by someone else. Please refresh and try again.',
            current_version: Number(existingRes.version || 1),
          });
        }
        const allowed = ['confirmed', 'seated', 'cancelled', 'completed'];
        const status = allowed.includes(b.status) ? b.status : existingRes.status;
        try {
          const upd = db
            .prepare('UPDATE reservations SET status = ?, table_number = COALESCE(?, table_number), version = COALESCE(version, 1) + 1 WHERE id = ? AND restaurant_id = ? AND COALESCE(version, 1) = ?')
            .run(status, b.table_number ? Number(b.table_number) : null, resId, rest.id, Number(existingRes.version || 1));
          if (!upd.changes) {
            return json(res, 409, { error: 'Concurrent booking update conflict. Please refresh and try again.' });
          }
        } catch (err) {
          if (String(err.message || '').includes('UNIQUE constraint')) {
            return json(res, 409, { error: 'That table is already booked for the same time slot. Please choose another table.' });
          }
          throw err;
        }
        broadcast(rest.id, 'bookings_updated', { type: 'reservation' });
        const updated = db.prepare('SELECT * FROM reservations WHERE id = ? AND restaurant_id = ?').get(resId, rest.id);
        return json(res, 200, { ok: true, reservation: updated });
      }

      if (method === 'GET' && sub === '/waitlist') {
        const rows = db.prepare("SELECT * FROM waitlist WHERE restaurant_id = ? AND status = 'waiting' ORDER BY token_no ASC").all(rest.id);
        return json(res, 200, { waitlist: rows });
      }
      if (method === 'POST' && sub === '/waitlist') {
        const b = await readBody(req);
        const name = String(b.guest_name || '').trim().slice(0, 80);
        if (!name) return json(res, 400, { error: 'Guest name is required.' });
        const maxTok = db.prepare('SELECT COALESCE(MAX(token_no), 0) AS m FROM waitlist WHERE restaurant_id = ?').get(rest.id).m;
        const ahead = db.prepare("SELECT COUNT(*) AS c FROM waitlist WHERE restaurant_id = ? AND status = 'waiting'").get(rest.id).c;
        const est = Math.max(5, (ahead + 1) * 8);
        const info = db
          .prepare(
            `INSERT INTO waitlist (restaurant_id, token_no, guest_name, guest_phone, party_size, est_wait_mins, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?)`
          )
          .run(rest.id, maxTok + 1, name, String(b.guest_phone || '').slice(0, 20), Math.max(1, Math.min(20, Number(b.party_size) || 2)), est, Date.now());
        const row = db.prepare('SELECT * FROM waitlist WHERE id = ?').get(Number(info.lastInsertRowid));
        broadcast(rest.id, 'bookings_updated', { type: 'waitlist', row });
        return json(res, 201, { entry: row });
      }
      const waitPatch = sub.match(/^\/waitlist\/(\d+)$/);
      if (method === 'PATCH' && waitPatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const b = await readBody(req);
        const status = ['waiting', 'seated', 'left'].includes(b.status) ? b.status : 'seated';
        db.prepare('UPDATE waitlist SET status = ? WHERE id = ? AND restaurant_id = ?').run(status, Number(waitPatch[1]), rest.id);
        broadcast(rest.id, 'bookings_updated', { type: 'waitlist' });
        return json(res, 200, { ok: true });
      }

      // ---------- Raw Materials Inventory & Expenses ----------
      if (method === 'GET' && sub === '/inventory') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const materials = db.prepare('SELECT * FROM raw_materials WHERE restaurant_id = ? ORDER BY (qty <= reorder_level) DESC, name ASC').all(rest.id);
        return json(res, 200, { materials });
      }
      if (method === 'POST' && sub === '/inventory') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const b = await readBody(req);
        const name = String(b.name || '').trim();
        if (!name) return json(res, 400, { error: 'Material name required.' });
        const info = db
          .prepare('INSERT INTO raw_materials (restaurant_id, name, unit, qty, reorder_level, unit_cost, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(rest.id, name, String(b.unit || 'kg').slice(0, 12), Math.max(0, Number(b.qty) || 0), Math.max(0, Number(b.reorder_level) || 5), Math.max(0, Number(b.unit_cost) || 0), Date.now());
        return json(res, 201, { material: db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(Number(info.lastInsertRowid)) });
      }
      const invMatch = sub.match(/^\/inventory\/(\d+)$/);
      if (method === 'PATCH' && invMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const cur = db.prepare('SELECT * FROM raw_materials WHERE id = ? AND restaurant_id = ?').get(Number(invMatch[1]), rest.id);
        if (!cur) return json(res, 404, { error: 'Material not found.' });
        const b = await readBody(req);
        const nextQty = b.add_qty !== undefined ? Math.max(0, cur.qty + Number(b.add_qty)) : b.qty !== undefined ? Math.max(0, Number(b.qty)) : cur.qty;
        db.prepare('UPDATE raw_materials SET qty = ?, reorder_level = ?, unit_cost = ?, updated_at = ? WHERE id = ?').run(
          nextQty,
          b.reorder_level !== undefined ? Number(b.reorder_level) : cur.reorder_level,
          b.unit_cost !== undefined ? Number(b.unit_cost) : cur.unit_cost,
          Date.now(),
          cur.id
        );
        return json(res, 200, { material: db.prepare('SELECT * FROM raw_materials WHERE id = ?').get(cur.id) });
      }
      if (method === 'DELETE' && invMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        db.prepare('DELETE FROM raw_materials WHERE id = ? AND restaurant_id = ?').run(Number(invMatch[1]), rest.id);
        return json(res, 200, { ok: true });
      }

      if (method === 'GET' && sub === '/expenses') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const expenses = db.prepare('SELECT * FROM expenses WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 80').all(rest.id);
        return json(res, 200, { expenses });
      }
      if (method === 'POST' && sub === '/expenses') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const b = await readBody(req);
        const amount = Number(b.amount);
        if (!Number.isFinite(amount) || amount <= 0) return json(res, 400, { error: 'Enter a valid expense amount.' });
        const info = db
          .prepare('INSERT INTO expenses (restaurant_id, expense_date, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(rest.id, b.expense_date || new Date().toISOString().slice(0, 10), String(b.category || 'Supplies').slice(0, 40), amount, String(b.note || '').slice(0, 160), Date.now());
        return json(res, 201, { expense: db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(info.lastInsertRowid)) });
      }
      const expDelMatch = sub.match(/^\/expenses\/(\d+)$/);
      if (method === 'DELETE' && expDelMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        db.prepare('DELETE FROM expenses WHERE id = ? AND restaurant_id = ?').run(Number(expDelMatch[1]), rest.id);
        return json(res, 200, { ok: true });
      }

      // ---------- Analytics Pro & Net P&L & Menu Engineering Matrix ----------
      if (method === 'GET' && sub === '/analytics/pro') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const since7d = startOfDayMs() - 6 * 86400_000;
        const since30d = startOfDayMs() - 29 * 86400_000;

        const categoryMix = db
          .prepare(
            `SELECT COALESCE(c.name, 'Other') AS category, SUM(oi.quantity * oi.price) AS revenue, SUM(oi.quantity) AS qty
             FROM order_items oi
             JOIN orders o ON o.id = oi.order_id
             LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
             LEFT JOIN categories c ON c.id = mi.category_id
             WHERE o.restaurant_id = ? AND o.created_at >= ? AND o.status != 'cancelled'
             GROUP BY category ORDER BY revenue DESC`
          )
          .all(rest.id, since30d);

        const orderModes = db
          .prepare(
            `SELECT COALESCE(order_mode, 'dine_in') AS mode, COUNT(*) AS count, SUM(total) AS revenue
             FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status != 'cancelled'
             GROUP BY mode`
          )
          .all(rest.id, since30d);

        const dailyTrend = [];
        for (let i = 6; i >= 0; i--) {
          const dStart = startOfDayMs() - i * 86400_000;
          const dEnd = dStart + 86400_000;
          const label = new Date(dStart).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
          const dateIso = new Date(dStart).toISOString().slice(0, 10);
          const sales = db
            .prepare(`SELECT COALESCE(SUM(total), 0) AS s FROM orders WHERE restaurant_id = ? AND created_at >= ? AND created_at < ? AND status != 'cancelled'`)
            .get(rest.id, dStart, dEnd).s;
          const exp = db
            .prepare(`SELECT COALESCE(SUM(amount), 0) AS e FROM expenses WHERE restaurant_id = ? AND expense_date = ?`)
            .get(rest.id, dateIso).e;
          dailyTrend.push({ label, sales: Math.round(sales), expenses: Math.round(exp) });
        }

        // Peak hour heatmap: 7 days x 12 hour buckets (10am-9pm)
        const heatOrders = db
          .prepare(`SELECT created_at FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status != 'cancelled'`)
          .all(rest.id, since30d);
        const heatmap = Array.from({ length: 7 }, (_, dow) => ({
          day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow],
          hours: Array(12).fill(0),
        }));
        for (const o of heatOrders) {
          const dt = new Date(o.created_at);
          const hrIdx = dt.getHours() - 10;
          if (hrIdx >= 0 && hrIdx < 12) heatmap[dt.getDay()].hours[hrIdx] += 1;
        }

        // Menu Engineering Matrix (Stars / Plowhorses / Puzzles / Dogs)
        const dishPerf = db
          .prepare(
            `SELECT mi.id, mi.name, mi.price, COALESCE(NULLIF(mi.cost_price, 0), ROUND(mi.price * 0.35)) AS cost_price,
                    COALESCE(SUM(CASE WHEN o.status != 'cancelled' AND o.created_at >= ? THEN oi.quantity ELSE 0 END), 0) AS qty_sold
             FROM menu_items mi
             LEFT JOIN order_items oi ON oi.menu_item_id = mi.id
             LEFT JOIN orders o ON o.id = oi.order_id
             WHERE mi.restaurant_id = ?
             GROUP BY mi.id`
          )
          .all(since30d, rest.id);
        const avgQty = dishPerf.reduce((s, d) => s + d.qty_sold, 0) / Math.max(1, dishPerf.length);
        const avgMargin = dishPerf.reduce((s, d) => s + (d.price - d.cost_price), 0) / Math.max(1, dishPerf.length);
        const menuMatrix = dishPerf.map((d) => {
          const margin = Math.round(d.price - d.cost_price);
          const highPop = d.qty_sold >= avgQty;
          const highMar = margin >= avgMargin;
          const quadrant = highPop && highMar ? 'Star' : highPop && !highMar ? 'Plowhorse' : !highPop && highMar ? 'Puzzle' : 'Dog';
          return { ...d, margin, revenue: Math.round(d.qty_sold * d.price), quadrant };
        }).sort((a, b) => b.revenue - a.revenue);

        // Net P&L (30d)
        const totalSales30d = Math.round(db.prepare(`SELECT COALESCE(SUM(total), 0) AS s FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status != 'cancelled'`).get(rest.id, since30d).s);
        const estFoodCost30d = Math.round(dishPerf.reduce((s, d) => s + d.qty_sold * d.cost_price, 0));
        const expenses30d = Math.round(db.prepare(`SELECT COALESCE(SUM(amount), 0) AS e FROM expenses WHERE restaurant_id = ? AND created_at >= ?`).get(rest.id, since30d).e);
        const netProfit = totalSales30d - estFoodCost30d - expenses30d;
        const loyaltyTotal = db.prepare('SELECT COUNT(*) AS members, COALESCE(SUM(points), 0) AS totalPoints FROM loyalty_wallets WHERE restaurant_id = ?').get(rest.id);

        return json(res, 200, {
          categoryMix,
          orderModes,
          dailyTrend,
          heatmap,
          menuMatrix,
          pnl: { totalSales: totalSales30d, estFoodCost: estFoodCost30d, expenses: expenses30d, netProfit, marginPct: totalSales30d ? Math.round((netProfit / totalSales30d) * 100) : 0 },
          loyaltyTotal,
        });
      }

      // ---------- Staff Shifts & Equal Tip Pool Split ----------
      if (method === 'GET' && sub === '/shifts') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const todayStr = new Date().toISOString().slice(0, 10);
        const shifts = db.prepare('SELECT * FROM staff_shifts WHERE restaurant_id = ? ORDER BY (clock_out IS NULL) DESC, clock_in DESC LIMIT 40').all(rest.id);
        const tipsToday = Math.round(
          db.prepare(`SELECT COALESCE(SUM(tip), 0) AS t FROM orders WHERE restaurant_id = ? AND created_at >= ? AND status != 'cancelled'`).get(rest.id, startOfDayMs()).t
        );
        const activeToday = shifts.filter((s) => s.shift_date === todayStr).length || 1;
        return json(res, 200, {
          shifts,
          tipsToday,
          staffCountToday: shifts.filter((s) => s.shift_date === todayStr).length,
          tipSharePerStaff: Math.round(tipsToday / activeToday),
        });
      }
      if (method === 'POST' && sub === '/shifts/clock-in') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const b = await readBody(req);
        const userName = String(b.user_name || auth.user.name).trim().slice(0, 80);
        const role = String(b.role || 'Staff').trim().slice(0, 40);
        const info = db
          .prepare('INSERT INTO staff_shifts (restaurant_id, user_name, role, clock_in, shift_date) VALUES (?, ?, ?, ?, ?)')
          .run(rest.id, userName, role, Date.now(), new Date().toISOString().slice(0, 10));
        return json(res, 201, { shift: db.prepare('SELECT * FROM staff_shifts WHERE id = ?').get(Number(info.lastInsertRowid)) });
      }
      const clockOutMatch = sub.match(/^\/shifts\/(\d+)\/clock-out$/);
      if (method === 'POST' && clockOutMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        db.prepare('UPDATE staff_shifts SET clock_out = ? WHERE id = ? AND restaurant_id = ?').run(Date.now(), Number(clockOutMatch[1]), rest.id);
        return json(res, 200, { ok: true });
      }

      // ---------- Consent-Only WhatsApp Campaign Builder ----------
      if (method === 'GET' && sub === '/campaigns') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const campaigns = db.prepare('SELECT * FROM campaigns WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 30').all(rest.id);
        const consentedCount = db.prepare("SELECT COUNT(DISTINCT guest_phone) AS c FROM reviews WHERE restaurant_id = ? AND whatsapp_consent = 1 AND guest_phone != ''").get(rest.id).c;
        return json(res, 200, { campaigns, consentedCount });
      }
      if (method === 'POST' && sub === '/campaigns') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const b = await readBody(req);
        const title = String(b.title || '').trim().slice(0, 80);
        const message = String(b.message || '').trim().slice(0, 500);
        if (!title || !message) return json(res, 400, { error: 'Campaign title and message are required.' });
        const recipients = db
          .prepare("SELECT DISTINCT guest_phone, guest_name FROM reviews WHERE restaurant_id = ? AND whatsapp_consent = 1 AND guest_phone != ''")
          .all(rest.id);
        const now = Date.now();
        const info = db
          .prepare('INSERT INTO campaigns (restaurant_id, title, message, audience, recipients_count, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(rest.id, title, message, 'consented_all', recipients.length, rest.wa_enabled ? 'queued_live' : 'sent_demo', now);
        for (const r of recipients) {
          await dispatchWhatsApp(db, {
            restaurant: rest,
            recipientType: 'guest',
            toPhone: r.guest_phone,
            messageType: 'campaign',
            bodyText: `${rest.name}: ${message}\nReply STOP to opt out.`,
            consentVerified: true,
            broadcast,
          }).catch(() => {});
        }
        return json(res, 201, { campaign: db.prepare('SELECT * FROM campaigns WHERE id = ?').get(Number(info.lastInsertRowid)) });
      }

      // Live Pitch: Instant Rush Simulator (spawns realistic multi-table floor activity!)
      if (method === 'POST' && sub === '/demo/rush') {
        const dishes = db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ? AND is_available = 1').all(rest.id);
        if (!dishes.length) return json(res, 400, { error: 'No available dishes to simulate.' });
        const pick = (regex) => dishes.find((d) => regex.test(d.name)) || dishes[0];
        const chai = pick(/chai/i);
        const roll = pick(/roll/i);
        const biryani = pick(/biryani/i);
        const now = Date.now();

        const insRush = (tbl, party, name, list, modsText, extra, status) => {
          const subT = list.reduce((s, [d, q, ex = 0]) => s + (d.price + ex) * q, 0);
          const tax = Math.round(subT * 0.05);
          const total = subT + tax;
          const code = createOrderCode(rest.id);
          const info = db
            .prepare(
              `INSERT INTO orders (restaurant_id, order_code, invoice_no, table_number, source, party_size, guest_name, status, payment_status, subtotal, tax, total, session_closed, created_at, updated_at)
               VALUES (?, ?, ?, ?, 'qr', ?, ?, ?, 'unpaid', ?, ?, ?, 0, ?, ?)`
            )
            .run(rest.id, code, createInvoiceNo(rest), tbl, party, name, status, subT, tax, total, now, now);
          const oid = Number(info.lastInsertRowid);
          const insOI = db.prepare(
            `INSERT INTO order_items (order_id, menu_item_id, name, price, quantity, station, modifiers_text, unit_extra)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          );
          for (const [d, q, ex = 0, mt = ''] of list) {
            insOI.run(oid, d.id, d.name, d.price + ex, q, d.station, mt, ex);
          }
          recomputeTableStatus(rest.id, tbl);
          return hydrateOrders([db.prepare('SELECT * FROM orders WHERE id = ?').get(oid)])[0];
        };

        const o1 = insRush(2, 4, 'Vikram (Family)', [[biryani, 1, 180, 'Family Share (Serves 2), Boondi Raita'], [chai, 2, 0, 'Kulhad Regular, Less Sugar']], '', 0, 'new');
        const o2 = insRush(4, 2, 'Anjali', [[roll, 1, 30, 'Single Roll, Extra Cheese, Jain (No Onion/Garlic)']], '', 0, 'cooking');
        const al = db
          .prepare(`INSERT INTO service_alerts (restaurant_id, table_number, alert_type, reason, status, created_at) VALUES (?, 6, 'waiter', 'Water refill & extra plates', 'open', ?)`)
          .run(rest.id, now);
        recomputeTableStatus(rest.id, 6);
        const alertObj = db.prepare('SELECT * FROM service_alerts WHERE id = ?').get(Number(al.lastInsertRowid));

        broadcast(rest.id, 'order_created', o1);
        broadcast(rest.id, 'order_created', o2);
        broadcast(rest.id, 'alert_created', alertObj);
        broadcast(rest.id, 'tables_updated', { rush: true });

        dispatchWhatsApp(db, {
          restaurant: rest,
          recipientType: 'owner',
          toPhone: rest.wa_owner_phone,
          messageType: 'new_order',
          bodyText: `Rush Alert! 2 new orders:\n• Table 2: ₹${o1.total} (${o1.order_code})\n• Table 4: ₹${o2.total} (${o2.order_code})\n• Table 6 needs water`,
          broadcast,
        }).catch(() => {});

        return json(res, 201, { ok: true, orders: [o1, o2], alert: alertObj });
      }

      // Live Pitch: 5-second white-label rebrand during owner meeting!
      if (method === 'POST' && sub === '/demo/rebrand') {
        const b = await readBody(req);
        const name = String(b.name || '').trim().slice(0, 60);
        if (!name) return json(res, 400, { error: 'Enter a restaurant name.' });
        const color = /^#[0-9a-fA-F]{6}$/.test(b.brand_color || '') ? b.brand_color : rest.brand_color;
        const upi = String(b.upi_id || `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}@upi`).slice(0, 80);
        db.prepare('UPDATE restaurants SET name = ?, brand_color = ?, upi_id = ?, upi_name = ? WHERE id = ?').run(
          name,
          color,
          upi,
          name,
          rest.id
        );
        const updated = publicRestaurant(db.prepare('SELECT * FROM restaurants WHERE id = ?').get(rest.id));
        broadcast(rest.id, 'menu_updated', { restaurant: updated });
        return json(res, 200, { restaurant: updated });
      }

      // ---------- Protected Dashboard / Staff APIs ----------
      if (method === 'GET' && sub === '/dashboard') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const todayStats = computeStats(rest.id, startOfDayMs());
        const tables = db
          .prepare('SELECT * FROM tables WHERE restaurant_id = ? ORDER BY number ASC')
          .all(rest.id);
        const openOrders = hydrateOrders(
          db
            .prepare(
              `SELECT * FROM orders
               WHERE restaurant_id = ? AND session_closed = 0 AND status != 'cancelled'
               ORDER BY created_at DESC`
            )
            .all(rest.id)
        );
        const lowStock = db
          .prepare(
            `SELECT id, name, stock_qty, is_available FROM menu_items
             WHERE restaurant_id = ? AND (stock_qty <= 8 OR is_available = 0)
             ORDER BY stock_qty ASC`
          )
          .all(rest.id);
        const alerts = db
          .prepare(`SELECT * FROM service_alerts WHERE restaurant_id = ? AND status = 'open' ORDER BY created_at DESC`)
          .all(rest.id);
        const reviewStats = db
          .prepare(
            `SELECT COUNT(*) AS count, AVG(rating) AS avgRating,
                    SUM(CASE WHEN whatsapp_consent = 1 THEN 1 ELSE 0 END) AS consentedCount
             FROM reviews WHERE restaurant_id = ?`
          )
          .get(rest.id);
        const defaultPwCount = db
          .prepare('SELECT COUNT(*) AS c FROM users WHERE restaurant_id = ? AND is_default_password = 1')
          .get(rest.id).c;
        return json(res, 200, {
          restaurant: publicRestaurant(rest),
          stats: todayStats,
          tables,
          openOrders,
          lowStock,
          alerts,
          reviewStats: {
            count: reviewStats.count,
            avgRating: reviewStats.avgRating ? Number(reviewStats.avgRating.toFixed(1)) : 0,
            consentedCount: reviewStats.consentedCount || 0,
          },
          securityWarnings: {
            defaultPasswordInUse: defaultPwCount > 0,
            httpsActive: req.headers['x-forwarded-proto'] === 'https',
          },
        });
      }

      if (method === 'GET' && sub === '/orders') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const limit = Math.min(200, Number(url.searchParams.get('limit') || 80));
        const orders = hydrateOrders(
          db
            .prepare('SELECT * FROM orders WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT ?')
            .all(rest.id, limit)
        );
        return json(res, 200, { orders });
      }

      // Pay single order
      const payMatch = sub.match(/^\/orders\/(\d+)\/pay$/);
      if (method === 'PATCH' && payMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const oid = Number(payMatch[1]);
        const body = await readBody(req);
        const payMethod = ['cash', 'card', 'upi', 'online'].includes(body.payment_method)
          ? body.payment_method
          : 'cash';
        const existing = db.prepare('SELECT * FROM orders WHERE id = ? AND restaurant_id = ?').get(oid, rest.id);
        if (!existing) return json(res, 404, { error: 'Order not found.' });
        const closeSession = body.close_session ? 1 : existing.session_closed;
        db.prepare(
          `UPDATE orders SET payment_status = 'paid', payment_method = ?, session_closed = ?, updated_at = ? WHERE id = ?`
        ).run(payMethod, closeSession, Date.now(), oid);
        recomputeTableStatus(rest.id, existing.table_number);
        const updated = hydrateOrders([db.prepare('SELECT * FROM orders WHERE id = ?').get(oid)])[0];
        broadcast(rest.id, 'order_updated', updated);
        broadcast(rest.id, 'display_updated', { order_code: updated.order_code, status: updated.status });
        broadcast(rest.id, 'tables_updated', { tableNumber: existing.table_number });
        return json(res, 200, { order: updated });
      }

      // Settle entire table (cashier closes table bill)
      const settleMatch = sub.match(/^\/table\/(\d+)\/settle$/);
      if (method === 'POST' && settleMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const tableNumber = Number(settleMatch[1]);
        const body = await readBody(req);
        const payMethod = ['cash', 'card', 'upi', 'online'].includes(body.payment_method)
          ? body.payment_method
          : 'upi';
        const now = Date.now();
        db.prepare(
          `UPDATE orders SET payment_status = 'paid', payment_method = ?, session_closed = 1, status = CASE WHEN status = 'cancelled' THEN 'cancelled' ELSE 'served' END, updated_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND session_closed = 0`
        ).run(payMethod, now, rest.id, tableNumber);
        db.prepare(
          `UPDATE service_alerts SET status = 'acknowledged', resolved_at = ?
           WHERE restaurant_id = ? AND table_number = ? AND status = 'open'`
        ).run(now, rest.id, tableNumber);
        db.prepare('UPDATE tables SET needs_cleaning = 1 WHERE restaurant_id = ? AND number = ?').run(rest.id, tableNumber);
        recomputeTableStatus(rest.id, tableNumber);
        broadcast(rest.id, 'tables_updated', { tableNumber });
        broadcast(rest.id, 'order_updated', { table_number: tableNumber, settled: true });
        return json(res, 200, { ok: true });
      }

      // Reports: Monthly One-Page Report (Step 10, p.22)
      if (method === 'GET' && sub === '/reports/monthly') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const stats = computeStats(rest.id, startOfMonthMs());
        const today = computeStats(rest.id, startOfDayMs());
        const busiest = [...stats.hourly]
          .sort((a, b) => b.orders - a.orders)
          .slice(0, 3)
          .filter((h) => h.orders > 0);
        const careLogs = db
          .prepare('SELECT * FROM care_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 20')
          .all(rest.id);
        const reviewSummary = db
          .prepare(
            `SELECT COUNT(*) AS count, AVG(rating) AS avgRating FROM reviews WHERE restaurant_id = ? AND created_at >= ?`
          )
          .get(rest.id, startOfMonthMs());
        return json(res, 200, {
          restaurant: publicRestaurant(rest),
          monthLabel: new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
          stats,
          today,
          busiestHours: busiest,
          careLogs,
          reviewSummary: {
            count: reviewSummary.count,
            avgRating: reviewSummary.avgRating ? Number(reviewSummary.avgRating.toFixed(1)) : 0,
          },
        });
      }

      if (method === 'GET' && sub === '/reports/export.csv') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const rows = db
          .prepare('SELECT * FROM orders WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 1000')
          .all(rest.id);
        const header = ['Order Code', 'Table', 'Status', 'Payment Status', 'Method', 'Subtotal', 'Tax', 'Total', 'Date'];
        const lines = [header.join(',')];
        for (const r of rows) {
          lines.push(
            [
              r.order_code,
              r.table_number,
              r.status,
              r.payment_status,
              r.payment_method,
              r.subtotal,
              r.tax,
              r.total,
              new Date(r.created_at).toISOString(),
            ]
              .map(csvCell)
              .join(',')
          );
        }
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${rest.slug}-orders.csv"`,
        });
        res.end(lines.join('\n'));
        return;
      }

      // Reviews & Consented CRM
      if (method === 'GET' && sub === '/reviews') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const reviews = db
          .prepare('SELECT * FROM reviews WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 200')
          .all(rest.id);
        return json(res, 200, { reviews });
      }

      if (method === 'GET' && sub === '/reviews/export.csv') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const rows = db
          .prepare('SELECT * FROM reviews WHERE restaurant_id = ? AND whatsapp_consent = 1 ORDER BY created_at DESC')
          .all(rest.id);
        const lines = ['Name,Phone,Rating,Tags,Comment,Consent Timestamp'];
        for (const r of rows) {
          lines.push(
            [
              r.guest_name,
              r.guest_phone,
              r.rating,
              r.tags,
              r.comment,
              r.consent_timestamp ? new Date(r.consent_timestamp).toISOString() : '',
            ]
              .map(csvCell)
              .join(',')
          );
        }
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${rest.slug}-consented-guests.csv"`,
        });
        res.end(lines.join('\n'));
        return;
      }

      // WhatsApp logs & actions
      if (method === 'GET' && sub === '/whatsapp/logs') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const logs = db
          .prepare('SELECT * FROM whatsapp_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 60')
          .all(rest.id);
        return json(res, 200, { logs, waConfigured: Boolean(rest.wa_phone_number_id && rest.wa_access_token) });
      }

      if (method === 'POST' && sub === '/whatsapp/daily-summary') {
        const stats = computeStats(rest.id, startOfDayMs());
        const msg = buildDailySummaryMessage(rest, stats);
        const result = await dispatchWhatsApp(db, {
          restaurant: rest,
          recipientType: 'owner',
          toPhone: rest.wa_owner_phone,
          messageType: 'daily_summary',
          bodyText: msg,
          broadcast,
        });
        return json(res, 200, result);
      }

      if (method === 'POST' && sub === '/whatsapp/test') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const result = await dispatchWhatsApp(db, {
          restaurant: rest,
          recipientType: 'owner',
          toPhone: rest.wa_owner_phone,
          messageType: 'test',
          bodyText: `Test alert from ${rest.name} QR System.\nYour WhatsApp layer is wired and ready.`,
          broadcast,
        });
        return json(res, 200, result);
      }

      if (method === 'POST' && sub === '/whatsapp/review-request') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const body = await readBody(req);
        const review = db.prepare('SELECT * FROM reviews WHERE id = ? AND restaurant_id = ?').get(Number(body.review_id), rest.id);
        if (!review) return json(res, 404, { error: 'Guest record not found.' });
        if (!review.whatsapp_consent) {
          return json(res, 403, { error: 'Blocked: guest did not give explicit WhatsApp consent.' });
        }
        const link = `${getPrimaryBaseUrl(PORT)}/r/${rest.slug}/table/${review.table_number || 1}#review`;
        const result = await dispatchWhatsApp(db, {
          restaurant: rest,
          recipientType: 'guest',
          toPhone: review.guest_phone,
          messageType: 'review_request',
          bodyText: buildReviewMessage(rest, link),
          consentVerified: true,
          broadcast,
        });
        return json(res, 200, result);
      }

      // ---------- Owner-only Menu / Settings / Tables / Care Logs ----------
      if (method === 'POST' && sub === '/categories') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        if (!name) return json(res, 400, { error: 'Category name required.' });
        const info = db
          .prepare('INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)')
          .run(rest.id, name, String(body.name_hi || ''), Number(body.sort_order || 99));
        broadcast(rest.id, 'menu_updated', { reason: 'category' });
        return json(res, 201, { category: db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid)) });
      }

      const catDelMatch = sub.match(/^\/categories\/(\d+)$/);
      if (method === 'DELETE' && catDelMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        db.prepare('DELETE FROM categories WHERE id = ? AND restaurant_id = ?').run(Number(catDelMatch[1]), rest.id);
        broadcast(rest.id, 'menu_updated', { reason: 'category' });
        return json(res, 200, { ok: true });
      }

      if (method === 'POST' && sub === '/items') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        const price = Number(body.price);
        if (!name || !Number.isFinite(price) || price < 0) return json(res, 400, { error: 'Valid name and price required.' });
        const validStations = ['kitchen', 'pizza_oven', 'biryani', 'tandoor', 'grill', 'bar'];
        const modsJson = Array.isArray(body.modifiers) ? JSON.stringify(body.modifiers) : typeof body.modifiers_json === 'string' ? body.modifiers_json : '[]';
        const info = db
          .prepare(
            `INSERT INTO menu_items
             (restaurant_id, category_id, name, name_hi, description, price, cost_price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order, prep_mins, modifiers_json, pairs_with)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            rest.id,
            Number(body.category_id),
            name,
            String(body.name_hi || ''),
            String(body.description || ''),
            price,
            Number.isFinite(Number(body.cost_price)) ? Math.max(0, Number(body.cost_price)) : Math.round(price * 0.35),
            body.is_veg === false ? 0 : 1,
            body.is_popular ? 1 : 0,
            ['none', 'mild', 'medium', 'spicy'].includes(body.spice_level) ? body.spice_level : 'mild',
            validStations.includes(body.station) ? body.station : 'kitchen',
            String(body.image_url || '/images/veg-thali.svg'),
            Number.isFinite(Number(body.stock_qty)) ? Math.max(0, Number(body.stock_qty)) : 30,
            body.is_available === false ? 0 : 1,
            Number(body.sort_order || 99),
            Number.isFinite(Number(body.prep_mins)) ? Math.max(1, Number(body.prep_mins)) : 10,
            modsJson,
            String(body.pairs_with || '')
          );
        const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(info.lastInsertRowid));
        broadcast(rest.id, 'menu_updated', { item });
        return json(res, 201, { item });
      }

      const itemToggleMatch = sub.match(/^\/items\/(\d+)\/toggle$/);
      if (method === 'POST' && itemToggleMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const iid = Number(itemToggleMatch[1]);
        const item = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?').get(iid, rest.id);
        if (!item) return json(res, 404, { error: 'Dish not found.' });
        const nextAvail = item.is_available ? 0 : 1;
        const nextStock = nextAvail && item.stock_qty <= 0 ? 20 : item.stock_qty;
        db.prepare('UPDATE menu_items SET is_available = ?, stock_qty = ? WHERE id = ?').run(nextAvail, nextStock, iid);
        const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(iid);
        broadcast(rest.id, 'menu_updated', { item: updated });
        return json(res, 200, { item: updated });
      }

      const itemMatch = sub.match(/^\/items\/(\d+)$/);
      if (method === 'PATCH' && itemMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const iid = Number(itemMatch[1]);
        const existing = db.prepare('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?').get(iid, rest.id);
        if (!existing) return json(res, 404, { error: 'Dish not found.' });
        const b = await readBody(req);
        const validStations = ['kitchen', 'pizza_oven', 'biryani', 'tandoor', 'grill', 'bar'];
        const nextMods = Array.isArray(b.modifiers) ? JSON.stringify(b.modifiers) : typeof b.modifiers_json === 'string' ? b.modifiers_json : existing.modifiers_json;
        db.prepare(
          `UPDATE menu_items SET
            category_id = ?, name = ?, name_hi = ?, description = ?, price = ?, cost_price = ?,
            is_veg = ?, is_popular = ?, spice_level = ?, station = ?, image_url = ?,
            stock_qty = ?, is_available = ?, prep_mins = ?, modifiers_json = ?, pairs_with = ?
           WHERE id = ?`
        ).run(
          b.category_id !== undefined ? Number(b.category_id) : existing.category_id,
          b.name !== undefined ? String(b.name).trim() : existing.name,
          b.name_hi !== undefined ? String(b.name_hi) : existing.name_hi,
          b.description !== undefined ? String(b.description) : existing.description,
          b.price !== undefined ? Number(b.price) : existing.price,
          b.cost_price !== undefined ? Math.max(0, Number(b.cost_price)) : existing.cost_price || 0,
          b.is_veg !== undefined ? (b.is_veg ? 1 : 0) : existing.is_veg,
          b.is_popular !== undefined ? (b.is_popular ? 1 : 0) : existing.is_popular,
          b.spice_level !== undefined ? String(b.spice_level) : existing.spice_level,
          b.station !== undefined && validStations.includes(b.station) ? b.station : existing.station,
          b.image_url !== undefined ? String(b.image_url) : existing.image_url,
          b.stock_qty !== undefined ? Math.max(0, Number(b.stock_qty)) : existing.stock_qty,
          b.is_available !== undefined ? (b.is_available ? 1 : 0) : existing.is_available,
          b.prep_mins !== undefined ? Math.max(1, Number(b.prep_mins)) : existing.prep_mins || 10,
          nextMods,
          b.pairs_with !== undefined ? String(b.pairs_with) : existing.pairs_with || '',
          iid
        );
        const updated = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(iid);
        broadcast(rest.id, 'menu_updated', { item: updated });
        return json(res, 200, { item: updated });
      }

      if (method === 'DELETE' && itemMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        db.prepare('DELETE FROM menu_items WHERE id = ? AND restaurant_id = ?').run(Number(itemMatch[1]), rest.id);
        broadcast(rest.id, 'menu_updated', { reason: 'deleted' });
        return json(res, 200, { ok: true });
      }

      // Upload restaurant's own food photo (base64 data URL)
      if (method === 'POST' && sub === '/upload') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const body = await readBody(req, 5 * 1024 * 1024);
        const match = String(body.dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
        if (!match) return json(res, 400, { error: 'Please upload a PNG, JPG, or WebP image.' });
        const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
        const fileName = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 3 * 1024 * 1024) return json(res, 400, { error: 'Image must be under 3 MB.' });
        fs.writeFileSync(path.join(UPLOAD_DIR, fileName), buffer);
        return json(res, 201, { url: `/images/uploads/${fileName}` });
      }

      // Update table count
      if (method === 'PATCH' && sub === '/tables/count') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const body = await readBody(req);
        const count = Math.min(60, Math.max(1, Math.floor(Number(body.count))));
        const current = db.prepare('SELECT number FROM tables WHERE restaurant_id = ? ORDER BY number ASC').all(rest.id);
        const existingNums = new Set(current.map((t) => t.number));
        for (let i = 1; i <= count; i++) {
          if (!existingNums.has(i)) {
            db.prepare('INSERT INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, 4, ?)').run(
              rest.id, i, `Table ${i}`, 'Main Hall', 'free'
            );
          }
        }
        db.prepare('DELETE FROM tables WHERE restaurant_id = ? AND number > ? AND status = ?').run(rest.id, count, 'free');
        const tables = db.prepare('SELECT * FROM tables WHERE restaurant_id = ? ORDER BY number ASC').all(rest.id);
        broadcast(rest.id, 'tables_updated', { count });
        return json(res, 200, { tables });
      }

      // Daily auto-rotating QR token endpoint (Owner/Staff only)
      const qrTokenMatch = sub.match(/^\/qr-token\/(\d+)$/);
      if (method === 'GET' && qrTokenMatch) {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const tNum = Number(qrTokenMatch[1]);
        const row = getOrCreateDailyQrToken(db, rest.id, tNum);
        return json(res, 200, { table_number: tNum, qr_date: row.qr_date, token: row.token });
      }

      // White-label & integration settings (field-level allowlist + step-up auth for sensitive settlement keys)
      if (method === 'PATCH' && sub === '/settings') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const rawBody = await readBody(req);
        const ALLOWED_SETTINGS = [
          'name', 'tagline', 'brand_color', 'address', 'phone', 'gstin',
          'cgst_pct', 'sgst_pct', 'gst_enabled', 'upi_id', 'upi_name',
          'payment_counter_enabled', 'payment_upi_enabled', 'payment_online_enabled',
          'payment_online_provider', 'payment_online_key_id', 'payment_online_key_secret', 'payment_webhook_secret',
          'table_pin_enabled', 'daily_pin_auto', 'geo_enabled', 'geo_lat', 'geo_lng', 'geo_radius_m',
          'closing_time', 'wifi_note', 'offline_note',
          'wa_enabled', 'wa_phone_number_id', 'wa_access_token', 'wa_owner_phone',
          'wa_auto_order_alert', 'wa_auto_daily_summary', 'wa_auto_review_request',
          'webhook_url', 'webhook_secret',
        ];
        const b = pickAllowedFields(rawBody, ALLOWED_SETTINGS);

        // Step-Up Authentication: require current password before changing UPI settlement or secret tokens
        const sensitiveChanged =
          (b.upi_id !== undefined && String(b.upi_id).trim() !== String(rest.upi_id || '').trim()) ||
          (b.payment_online_key_secret !== undefined && b.payment_online_key_secret !== '') ||
          (b.wa_access_token !== undefined && b.wa_access_token !== '');
        if (sensitiveChanged && process.env.STEP_UP_REQUIRED !== '0') {
          if (!verifyStepUpPassword(db, auth.user.id, rawBody.current_password)) {
            return json(res, 403, { error: 'Step-up verification required: please enter your current owner password to change UPI or API secrets.' });
          }
        }
        db.prepare(
          `UPDATE restaurants SET
            name = ?, tagline = ?, brand_color = ?, address = ?, phone = ?, gstin = ?,
            cgst_pct = ?, sgst_pct = ?, gst_enabled = ?,
            upi_id = ?, upi_name = ?,
            payment_counter_enabled = ?, payment_upi_enabled = ?, payment_online_enabled = ?,
            payment_online_provider = ?, payment_online_key_id = ?, payment_online_key_secret = ?, payment_webhook_secret = ?,
            table_pin_enabled = ?,
            daily_pin_auto = ?,
            geo_enabled = ?,
            geo_lat = ?,
            geo_lng = ?,
            geo_radius_m = ?,
            closing_time = ?, wifi_note = ?, offline_note = ?,
            wa_enabled = ?, wa_phone_number_id = ?, wa_access_token = ?, wa_owner_phone = ?,
            wa_auto_order_alert = ?, wa_auto_daily_summary = ?, wa_auto_review_request = ?,
            webhook_url = ?, webhook_secret = ?
           WHERE id = ?`
        ).run(
          b.name !== undefined ? String(b.name).trim() || rest.name : rest.name,
          b.tagline !== undefined ? String(b.tagline) : rest.tagline,
          b.brand_color && /^#[0-9a-fA-F]{6}$/.test(b.brand_color) ? b.brand_color : rest.brand_color,
          b.address !== undefined ? String(b.address) : rest.address,
          b.phone !== undefined ? String(b.phone) : rest.phone,
          b.gstin !== undefined ? String(b.gstin) : rest.gstin,
          b.cgst_pct !== undefined ? Number(b.cgst_pct) : rest.cgst_pct,
          b.sgst_pct !== undefined ? Number(b.sgst_pct) : rest.sgst_pct,
          b.gst_enabled !== undefined ? (b.gst_enabled ? 1 : 0) : rest.gst_enabled,
          b.upi_id !== undefined ? String(b.upi_id).trim() : rest.upi_id,
          b.upi_name !== undefined ? String(b.upi_name).trim() : rest.upi_name,
          b.payment_counter_enabled !== undefined ? (b.payment_counter_enabled ? 1 : 0) : rest.payment_counter_enabled,
          b.payment_upi_enabled !== undefined ? (b.payment_upi_enabled ? 1 : 0) : rest.payment_upi_enabled,
          b.payment_online_enabled !== undefined ? (b.payment_online_enabled ? 1 : 0) : rest.payment_online_enabled,
          b.payment_online_provider !== undefined ? String(b.payment_online_provider) : rest.payment_online_provider,
          b.payment_online_key_id !== undefined ? String(b.payment_online_key_id) : rest.payment_online_key_id,
          b.payment_online_key_secret !== undefined && b.payment_online_key_secret !== '' ? String(b.payment_online_key_secret) : rest.payment_online_key_secret,
          b.payment_webhook_secret !== undefined && b.payment_webhook_secret !== '' ? String(b.payment_webhook_secret) : rest.payment_webhook_secret,
          b.table_pin_enabled !== undefined ? (b.table_pin_enabled ? 1 : 0) : rest.table_pin_enabled,
          b.daily_pin_auto !== undefined ? (b.daily_pin_auto ? 1 : 0) : (rest.daily_pin_auto ?? 1),
          b.geo_enabled !== undefined ? (b.geo_enabled ? 1 : 0) : (rest.geo_enabled ?? 0),
          b.geo_lat !== undefined && b.geo_lat !== '' ? Number(b.geo_lat) : rest.geo_lat,
          b.geo_lng !== undefined && b.geo_lng !== '' ? Number(b.geo_lng) : rest.geo_lng,
          b.geo_radius_m !== undefined ? Math.max(25, Math.min(2000, Math.floor(Number(b.geo_radius_m) || 120))) : (rest.geo_radius_m ?? 120),
          b.closing_time !== undefined ? String(b.closing_time) : rest.closing_time,
          b.wifi_note !== undefined ? String(b.wifi_note) : rest.wifi_note,
          b.offline_note !== undefined ? String(b.offline_note) : rest.offline_note,
          b.wa_enabled !== undefined ? (b.wa_enabled ? 1 : 0) : rest.wa_enabled,
          b.wa_phone_number_id !== undefined ? String(b.wa_phone_number_id) : rest.wa_phone_number_id,
          b.wa_access_token !== undefined && b.wa_access_token !== '' ? String(b.wa_access_token) : rest.wa_access_token,
          b.wa_owner_phone !== undefined ? String(b.wa_owner_phone) : rest.wa_owner_phone,
          b.wa_auto_order_alert !== undefined ? (b.wa_auto_order_alert ? 1 : 0) : rest.wa_auto_order_alert,
          b.wa_auto_daily_summary !== undefined ? (b.wa_auto_daily_summary ? 1 : 0) : rest.wa_auto_daily_summary,
          b.wa_auto_review_request !== undefined ? (b.wa_auto_review_request ? 1 : 0) : rest.wa_auto_review_request,
          b.webhook_url !== undefined ? String(b.webhook_url) : rest.webhook_url,
          b.webhook_secret !== undefined && b.webhook_secret !== '' ? String(b.webhook_secret) : rest.webhook_secret,
          rest.id
        );
        const updated = publicRestaurant(db.prepare('SELECT * FROM restaurants WHERE id = ?').get(rest.id));
        broadcast(rest.id, 'menu_updated', { restaurant: updated });
        return json(res, 200, { restaurant: updated });
      }

      // Reset demo data
      if (method === 'POST' && sub === '/reset-demo') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        resetRestaurantDemoData(db, rest.id);
        broadcast(rest.id, 'menu_updated', { reason: 'reset' });
        broadcast(rest.id, 'tables_updated', { reason: 'reset' });
        return json(res, 200, { ok: true });
      }

      // Trigger backup
      if (method === 'POST' && sub === '/backup') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const info = runBackup();
        return json(res, 201, info);
      }

      // Monthly care logs (Step 10)
      if (method === 'GET' && sub === '/care-logs') {
        const auth = requireAuth(req, res, slug, false);
        if (!auth) return;
        const logs = db.prepare('SELECT * FROM care_logs WHERE restaurant_id = ? ORDER BY created_at DESC LIMIT 50').all(rest.id);
        return json(res, 200, { logs });
      }
      if (method === 'POST' && sub === '/care-logs') {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        const body = await readBody(req);
        const summary = String(body.summary || '').trim();
        if (!summary) return json(res, 400, { error: 'Summary required.' });
        const ins = db
          .prepare('INSERT INTO care_logs (restaurant_id, log_date, category, summary, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(rest.id, body.log_date || new Date().toISOString().slice(0, 10), body.category || 'fix', summary, Date.now());
        return json(res, 201, { log: db.prepare('SELECT * FROM care_logs WHERE id = ?').get(Number(ins.lastInsertRowid)) });
      }
      const careDelMatch = sub.match(/^\/care-logs\/(\d+)$/);
      if (method === 'DELETE' && careDelMatch) {
        const auth = requireAuth(req, res, slug, true);
        if (!auth) return;
        db.prepare('DELETE FROM care_logs WHERE id = ? AND restaurant_id = ?').run(Number(careDelMatch[1]), rest.id);
        return json(res, 200, { ok: true });
      }

      // Playbook interactive checklists (Steps 2, 6, 9, 10 — persisted in SQLite!)
      if (method === 'GET' && sub === '/checklists') {
        const rows = db.prepare('SELECT item_key, checked FROM checklist_state WHERE restaurant_id = ?').all(rest.id);
        const state = {};
        for (const row of rows) state[row.item_key] = Boolean(row.checked);
        return json(res, 200, { state });
      }
      if (method === 'PATCH' && sub === '/checklists') {
        const body = await readBody(req);
        const key = String(body.item_key || '').slice(0, 80);
        if (!key) return json(res, 400, { error: 'item_key required.' });
        db.prepare(
          `INSERT INTO checklist_state (restaurant_id, item_key, checked, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(restaurant_id, item_key) DO UPDATE SET checked = excluded.checked, updated_at = excluded.updated_at`
        ).run(rest.id, key, body.checked ? 1 : 0, Date.now());
        return json(res, 200, { ok: true });
      }
    }

    if (!pathname.startsWith('/api/') && method === 'GET' && String(req.headers.accept || '').includes('text/html')) {
      const notFoundPath = path.join(PUBLIC_DIR, '404.html');
      fs.readFile(notFoundPath, 'utf8', (err, html) => {
        if (err) return json(res, 404, { error: 'Page not found.' });
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
        res.end(html);
      });
      return;
    }
    json(res, 404, { error: 'Endpoint not found.' });
  } catch (err) {
    console.error('[server error]', err);
    const msg = String(err?.message || '');
    if (msg.includes('UNIQUE constraint')) {
      return json(res, 409, { error: 'This record conflicts with an existing entry. Please check your input and try again.' });
    }
    json(res, 500, { error: 'Something went wrong on the server. Please try again.' });
  }
});

// Check if invoked directly
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '0.0.0.0', () => {
    const base = getPrimaryBaseUrl(PORT);
    console.log('');
    console.log('  ======================================================');
    console.log('    ZAVLO TECHNOLOGIES — Restaurant Automation Platform');
    console.log('  ======================================================');
    console.log(`    Hub / Demo     : http://localhost:${PORT}`);
    console.log(`    Super Admin    : http://localhost:${PORT}/superadmin`);
    console.log(`    Demo Menu T7   : ${base}/kesari-cafe/table/7`);
    console.log(`    Kitchen Screen : http://localhost:${PORT}/kesari-cafe/kitchen`);
    console.log(`    Owner Dashboard: http://localhost:${PORT}/kesari-cafe/dashboard`);
    console.log(`    Print QR Codes : http://localhost:${PORT}/kesari-cafe/qr`);
    console.log(`    Privacy Policy : http://localhost:${PORT}/privacy`);
    console.log(`    Playbook & ROI : http://localhost:${PORT}/playbook`);
    console.log('  ------------------------------------------------------');
    console.log('    Super Admin    : set SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD');
    console.log('    Demo Owner     : owner@kesaricafe.demo / kesari123');
    console.log('    Demo Staff     : kitchen@kesaricafe.demo / staff123');
    console.log('  ======================================================');
    console.log('');
  });
  const shutdown = (sig) => {
    console.log(`\nReceived ${sig}. Closing SQLite database cleanly...`);
    server.close(() => {
      try { db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); db.close(); } catch {}
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
