#!/usr/bin/env node
/**
 * Zavlo Technologies — Restaurant Onboarding CLI
 * Creates a new white-labeled restaurant tenant, tables, owner/staff logins,
 * and optionally imports menu items from a CSV file.
 *
 * Usage:
 *   node scripts/onboard-restaurant.js \
 *     --name "Spice Garden" \
 *     --slug spice-garden \
 *     --tables 12 \
 *     --upi "spicegarden@okaxis" \
 *     --phone "919876543210" \
 *     --owner-email "owner@spicegarden.in" \
 *     --staff-email "kitchen@spicegarden.in" \
 *     --gstin "36ABCDE1234F1Z5" \
 *     --color "#D9532F" \
 *     --menu ./docs/zavlo/sample-menu.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../lib/db.js';
import { hashPassword } from '../lib/auth.js';
import { loadEnvFile, getEnv } from '../lib/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(path.join(__dirname, '..', '.env'));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

function generatePassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(length);
  let pwd = '';
  for (let i = 0; i < length; i++) {
    pwd += chars[bytes[i] % chars.length];
  }
  return pwd;
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function importMenuCsv(db, restaurantId, csvPath) {
  const fullPath = path.resolve(csvPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Menu CSV not found: ${fullPath}`);
  }
  const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { categories: 0, items: 0 };

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (name) => headers.indexOf(name);

  const catCache = new Map();
  let catOrder = 0;
  let itemOrder = 0;

  const insertCat = db.prepare(
    'INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)'
  );
  const insertItem = db.prepare(
    `INSERT INTO menu_items
     (restaurant_id, category_id, name, name_hi, description, price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'mild', ?, '', 40, 1, ?)`
  );

  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvLine(lines[i]);
    const get = (k, fallback = '') => {
      const idx = col(k);
      return idx >= 0 && row[idx] !== undefined && row[idx] !== '' ? row[idx] : fallback;
    };

    const catName = get('category', 'Specials');
    const itemName = get('name');
    const price = Number(get('price', 0));
    if (!itemName || Number.isNaN(price) || price <= 0) continue;

    let categoryId = catCache.get(catName);
    if (!categoryId) {
      const info = insertCat.run(restaurantId, catName, '', catOrder++);
      categoryId = Number(info.lastInsertRowid);
      catCache.set(catName, categoryId);
    }

    const vegRaw = get('is_veg', '1').toLowerCase();
    const isVeg = vegRaw === '0' || vegRaw === 'false' || vegRaw === 'no' || vegRaw === 'nonveg' ? 0 : 1;
    const station = get('station', 'kitchen').toLowerCase();

    insertItem.run(
      restaurantId,
      categoryId,
      itemName,
      get('name_local', get('name_hi', '')),
      get('description', ''),
      price,
      isVeg,
      station,
      itemOrder++
    );
  }

  return { categories: catCache.size, items: itemOrder };
}

const args = parseArgs(process.argv.slice(2));
const name = args.name;
if (!name || name === true) {
  console.error('Error: --name "Restaurant Name" is required.');
  console.error('Example: node scripts/onboard-restaurant.js --name "Spice Garden" --tables 10 --upi "spice@okaxis" --owner-email "owner@spice.in"');
  process.exit(1);
}

const slug = slugify(args.slug || name);
const tablesCount = Math.max(1, Math.min(200, Number(args.tables || 10)));
const upiId = args.upi || '';
const phone = args.phone || '';
const gstin = args.gstin || '';
const brandColor = args.color || '#F26B1D';
const tagline = args.tagline || 'Powered by Zavlo Technologies';
const ownerEmail = (args['owner-email'] || `owner@${slug}.local`).toLowerCase();
const staffEmail = (args['staff-email'] || `kitchen@${slug}.local`).toLowerCase();
const ownerPassword = args['owner-password'] || generatePassword(12);
const staffPassword = args['staff-password'] || generatePassword(10);
const baseUrl = getEnv('PUBLIC_BASE_URL', 'http://localhost:3000').replace(/\/+$/, '');

const dataDir = path.resolve(getEnv('DATA_DIR', path.join(__dirname, '..', 'data')));
const dbPath = path.join(dataDir, 'kesari.sqlite');
const db = openDatabase(dbPath);

const existing = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get(slug);
if (existing) {
  console.error(`Error: Restaurant with slug "${slug}" already exists (id=${existing.id}).`);
  process.exit(1);
}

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
    tagline,
    brandColor,
    args.address || '',
    phone,
    gstin,
    gstin ? 1 : 0,
    upiId,
    name,
    phone,
    now
  );

const restaurantId = Number(info.lastInsertRowid);

const insertTable = db.prepare(
  'INSERT INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, ?, ?)'
);
for (let t = 1; t <= tablesCount; t++) {
  insertTable.run(restaurantId, t, `Table ${t}`, 'Main Hall', 4, 'free');
}

const insertUser = db.prepare(
  `INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
   VALUES (?, ?, ?, ?, ?, 0, ?)`
);
insertUser.run(restaurantId, ownerEmail, `${name} Owner`, 'owner', hashPassword(ownerPassword), now);
insertUser.run(restaurantId, staffEmail, `${name} Kitchen`, 'staff', hashPassword(staffPassword), now);

let menuResult = { categories: 0, items: 0 };
if (args.menu && args.menu !== true) {
  menuResult = importMenuCsv(db, restaurantId, args.menu);
}

db.close();

console.log('');
console.log('=== ZAVLO TECHNOLOGIES — RESTAURANT ONBOARDED ===');
console.log(`Name        : ${name} (slug: ${slug}, id: ${restaurantId})`);
console.log(`Tables      : ${tablesCount}`);
console.log(`UPI ID      : ${upiId || '(not set — update in Admin Settings)'}`);
console.log(`GSTIN       : ${gstin || '(not set — GST disabled)'}`);
console.log(`Menu Import : ${menuResult.categories} categories, ${menuResult.items} items`);
console.log('');
console.log('--- Share With Restaurant Owner (keep private!) ---');
console.log(`Guest Menu (T1) : ${baseUrl}/table/1?restaurant=${slug}`);
console.log(`Kitchen (KDS)   : ${baseUrl}/kitchen?restaurant=${slug}`);
console.log(`Admin Dashboard : ${baseUrl}/admin?restaurant=${slug}`);
console.log(`Print Table QRs : ${baseUrl}/qr-print?restaurant=${slug}`);
console.log(`Owner Login     : ${ownerEmail} / ${ownerPassword}`);
console.log(`Staff Login     : ${staffEmail} / ${staffPassword}`);
console.log('=================================================');
console.log('');
