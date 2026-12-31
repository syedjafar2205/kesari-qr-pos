import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';
import { ensureStackBurg } from './stackburg.js';

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  seedIfEmpty(db);
  ensureShowcaseBrands(db);
  ensureShowcaseUsers(db);
  ensureStackBurg(db);
  migrateHindiToTelugu(db);
  return db;
}

function ensureColumn(db, table, col, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
  if (!cols.includes(col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition};`);
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS restaurants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      tagline TEXT DEFAULT '',
      brand_color TEXT DEFAULT '#F26B1D',
      currency TEXT DEFAULT '₹',
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      gstin TEXT DEFAULT '',
      cgst_pct REAL DEFAULT 2.5,
      sgst_pct REAL DEFAULT 2.5,
      gst_enabled INTEGER DEFAULT 1,
      upi_id TEXT DEFAULT '',
      upi_name TEXT DEFAULT '',
      payment_counter_enabled INTEGER DEFAULT 1,
      payment_upi_enabled INTEGER DEFAULT 1,
      payment_online_enabled INTEGER DEFAULT 0,
      payment_online_provider TEXT DEFAULT 'razorpay',
      payment_online_key_id TEXT DEFAULT '',
      closing_time TEXT DEFAULT '23:00',
      wifi_note TEXT DEFAULT 'Paper menu is always available at the table.',
      offline_note TEXT DEFAULT 'If internet is down, staff will take orders directly at your table.',
      wa_enabled INTEGER DEFAULT 0,
      wa_phone_number_id TEXT DEFAULT '',
      wa_access_token TEXT DEFAULT '',
      wa_owner_phone TEXT DEFAULT '',
      wa_auto_order_alert INTEGER DEFAULT 1,
      wa_auto_daily_summary INTEGER DEFAULT 1,
      wa_auto_review_request INTEGER DEFAULT 1,
      webhook_url TEXT DEFAULT '',
      webhook_secret TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
      password_hash TEXT NOT NULL,
      is_default_password INTEGER DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      number INTEGER NOT NULL,
      label TEXT DEFAULT '',
      zone TEXT DEFAULT 'Main Hall',
      seats INTEGER DEFAULT 4,
      status TEXT DEFAULT 'free',
      UNIQUE(restaurant_id, number)
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_hi TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_hi TEXT DEFAULT '',
      description TEXT DEFAULT '',
      price REAL NOT NULL,
      is_veg INTEGER DEFAULT 1,
      is_popular INTEGER DEFAULT 0,
      spice_level TEXT DEFAULT 'mild',
      station TEXT DEFAULT 'kitchen',
      image_url TEXT DEFAULT '',
      stock_qty INTEGER DEFAULT 40,
      is_available INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      order_code TEXT NOT NULL,
      table_number INTEGER NOT NULL,
      guest_name TEXT DEFAULT '',
      guest_phone TEXT DEFAULT '',
      whatsapp_consent INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'new',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      payment_method TEXT DEFAULT '',
      subtotal REAL NOT NULL DEFAULT 0,
      tax REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      session_closed INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      station TEXT DEFAULT 'kitchen',
      note TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS service_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      alert_type TEXT NOT NULL,
      reason TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      resolved_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_number INTEGER,
      order_id INTEGER,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      tags TEXT DEFAULT '',
      comment TEXT DEFAULT '',
      guest_name TEXT DEFAULT '',
      guest_phone TEXT DEFAULT '',
      whatsapp_consent INTEGER DEFAULT 0,
      consent_timestamp INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS whatsapp_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      recipient_type TEXT NOT NULL,
      to_phone TEXT NOT NULL,
      message_type TEXT NOT NULL,
      body_text TEXT NOT NULL,
      status TEXT NOT NULL,
      mode TEXT NOT NULL,
      consent_verified INTEGER DEFAULT 0,
      provider_response TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS checklist_state (
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (restaurant_id, item_key)
    );

    CREATE TABLE IF NOT EXISTS care_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      log_date TEXT NOT NULL,
      category TEXT DEFAULT 'fix',
      summary TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      label TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('percent', 'flat')),
      value REAL NOT NULL,
      min_order REAL DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      UNIQUE(restaurant_id, code)
    );

    CREATE TABLE IF NOT EXISTS day_closes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      close_date TEXT NOT NULL,
      opening_float REAL DEFAULT 0,
      expected_cash REAL DEFAULT 0,
      actual_cash REAL DEFAULT 0,
      variance REAL DEFAULT 0,
      total_sales REAL DEFAULT 0,
      orders_count INTEGER DEFAULT 0,
      voided_count INTEGER DEFAULT 0,
      upi_total REAL DEFAULT 0,
      card_total REAL DEFAULT 0,
      cash_total REAL DEFAULT 0,
      notes TEXT DEFAULT '',
      closed_by TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    -- v2.0 Enterprise Restaurant OS Tables
    CREATE TABLE IF NOT EXISTS raw_materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      unit TEXT DEFAULT 'kg',
      qty REAL DEFAULT 0,
      reorder_level REAL DEFAULT 5,
      unit_cost REAL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      expense_date TEXT NOT NULL,
      category TEXT DEFAULT 'Supplies',
      amount REAL NOT NULL,
      note TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      guest_name TEXT NOT NULL,
      guest_phone TEXT DEFAULT '',
      party_size INTEGER DEFAULT 2,
      table_number INTEGER,
      slot_time TEXT NOT NULL,
      status TEXT DEFAULT 'confirmed', -- confirmed | seated | cancelled | completed
      note TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS waitlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      token_no INTEGER NOT NULL,
      guest_name TEXT NOT NULL,
      guest_phone TEXT DEFAULT '',
      party_size INTEGER DEFAULT 2,
      est_wait_mins INTEGER DEFAULT 15,
      status TEXT DEFAULT 'waiting', -- waiting | seated | left
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loyalty_wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      phone TEXT NOT NULL,
      name TEXT DEFAULT '',
      points INTEGER DEFAULT 0,
      visits INTEGER DEFAULT 0,
      total_spent REAL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      UNIQUE(restaurant_id, phone)
    );

    CREATE TABLE IF NOT EXISTS staff_shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      role TEXT DEFAULT 'Waiter',
      clock_in INTEGER NOT NULL,
      clock_out INTEGER,
      shift_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      audience TEXT DEFAULT 'consented_all',
      recipients_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'sent_demo',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_rest_created ON orders(restaurant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_rest_table ON orders(restaurant_id, table_number, session_closed);
    CREATE INDEX IF NOT EXISTS idx_alerts_rest_status ON service_alerts(restaurant_id, status);
  `);

  // Idempotent upgrades for existing databases
  ensureColumn(db, 'tables', 'party_size', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'tables', 'opened_at', 'INTEGER');
  ensureColumn(db, 'menu_items', 'prep_mins', 'INTEGER DEFAULT 10');
  ensureColumn(db, 'menu_items', 'modifiers_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'menu_items', 'pairs_with', "TEXT DEFAULT ''");
  ensureColumn(db, 'menu_items', 'cost_price', 'REAL DEFAULT 0');
  ensureColumn(db, 'orders', 'source', "TEXT DEFAULT 'qr'");
  ensureColumn(db, 'orders', 'party_size', 'INTEGER DEFAULT 2');
  ensureColumn(db, 'orders', 'promo_code', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'discount', 'REAL DEFAULT 0');
  ensureColumn(db, 'orders', 'tip', 'REAL DEFAULT 0');
  ensureColumn(db, 'orders', 'round_off', 'REAL DEFAULT 0');
  ensureColumn(db, 'orders', 'invoice_no', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'void_reason', "TEXT DEFAULT ''");
  ensureColumn(db, 'order_items', 'modifiers_text', "TEXT DEFAULT ''");
  ensureColumn(db, 'order_items', 'unit_extra', 'REAL DEFAULT 0');
  ensureColumn(db, 'restaurants', 'table_pin_enabled', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'restaurants', 'table_pin', "TEXT DEFAULT '4218'");
  ensureColumn(db, 'restaurants', 'daily_pin_auto', 'INTEGER DEFAULT 1');
  ensureColumn(db, 'restaurants', 'daily_pin_date', "TEXT DEFAULT ''");
  ensureColumn(db, 'restaurants', 'geo_enabled', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'restaurants', 'geo_lat', 'REAL');
  ensureColumn(db, 'restaurants', 'geo_lng', 'REAL');
  ensureColumn(db, 'restaurants', 'geo_radius_m', 'INTEGER DEFAULT 120');
  ensureColumn(db, 'restaurants', 'payment_online_key_secret', "TEXT DEFAULT ''");
  ensureColumn(db, 'restaurants', 'payment_webhook_secret', "TEXT DEFAULT ''");
  ensureColumn(db, 'restaurants', 'edit_window_sec', 'INTEGER DEFAULT 120');
  ensureColumn(db, 'restaurants', 'packing_fee', 'REAL DEFAULT 10');
  ensureColumn(db, 'orders', 'idempotency_key', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'modified_at', 'INTEGER');
  ensureColumn(db, 'orders', 'serve_pref', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'dietary_tags', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'is_parcel', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'orders', 'round_num', 'INTEGER DEFAULT 1');
  ensureColumn(db, 'order_items', 'is_ready', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'tables', 'needs_cleaning', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'orders', 'upi_utr', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'payment_verified_at', 'INTEGER');
  ensureColumn(db, 'orders', 'payment_verified_by', "TEXT DEFAULT ''");

  // v2.0 columns
  ensureColumn(db, 'restaurants', 'cuisine_type', "TEXT DEFAULT 'Cafe & Indian'");
  ensureColumn(db, 'restaurants', 'loyalty_enabled', 'INTEGER DEFAULT 1');
  ensureColumn(db, 'restaurants', 'loyalty_earn_per_inr', 'INTEGER DEFAULT 20');
  ensureColumn(db, 'restaurants', 'loyalty_point_value', 'REAL DEFAULT 1');
  ensureColumn(db, 'orders', 'order_mode', "TEXT DEFAULT 'dine_in'");
  ensureColumn(db, 'orders', 'delivery_address', "TEXT DEFAULT ''");
  ensureColumn(db, 'orders', 'loyalty_points_used', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'orders', 'loyalty_points_earned', 'INTEGER DEFAULT 0');

  // v3.0 Security & Data Integrity: Optimistic Locking + Daily Rotating QR Tokens + UNIQUE Constraints
  ensureColumn(db, 'orders', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'orders', 'upi_transaction_ref', "TEXT DEFAULT ''");
  ensureColumn(db, 'reservations', 'version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'reservations', 'table_number', 'INTEGER');
  ensureColumn(db, 'reservations', 'booking_slot', "TEXT DEFAULT ''");

  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_qr_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      table_number INTEGER NOT NULL,
      qr_date TEXT NOT NULL,
      token TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(restaurant_id, table_number, qr_date)
    );
  `);

  // Safe partial UNIQUE indexes (cleanly ignores blank/unassigned values)
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_upi_tx_ref
      ON orders(upi_transaction_ref)
      WHERE upi_transaction_ref IS NOT NULL AND upi_transaction_ref != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_reservations_unique_slot
      ON reservations(restaurant_id, table_number, booking_slot)
      WHERE table_number IS NOT NULL AND booking_slot != '' AND status != 'cancelled';
  `);
}

function seedIfEmpty(db) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM restaurants').get().c;
  if (count > 0) return;
  const now = Date.now();

  const restInfo = db
    .prepare(
      `INSERT INTO restaurants
       (slug, name, tagline, brand_color, cuisine_type, currency, address, phone, gstin, upi_id, upi_name, wa_owner_phone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'kesari-cafe',
      'Kesari Cafe',
      'Fresh kulhad chai, smoky rolls & homestyle Indian comfort food',
      '#F26B1D',
      'Indian Cafe & Thalis',
      '₹',
      '14 MG Road, Indiranagar, Bengaluru 560038',
      '9876543210',
      '29ABCDE1234F1Z5',
      'kesaricafe@upi',
      'Kesari Cafe',
      '9876543210',
      now
    );
  const rid = Number(restInfo.lastInsertRowid);

  const envOwnerPw =
    process.env.FORCE_DEMO_OWNER_PW === '1' && process.env.OWNER_INITIAL_PASSWORD && process.env.OWNER_INITIAL_PASSWORD.length >= 8
      ? process.env.OWNER_INITIAL_PASSWORD
      : null;
  db.prepare(
    `INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(rid, 'owner@kesaricafe.demo', 'Manish (Owner)', 'owner', hashPassword(envOwnerPw || 'kesari123'), envOwnerPw ? 0 : 1, now);
  db.prepare(
    `INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  ).run(rid, 'kitchen@kesaricafe.demo', 'Raju (Kitchen & Staff)', 'staff', hashPassword('staff123'), now);

  seedRestaurantContent(db, rid, now, true);
}

// Idempotently add the Pizza/Burger Cafe & Biryani/Chicken Restaurant + backfill v2 ops data on existing DBs
function ensureShowcaseBrands(db) {
  const now = Date.now();

  // 1. Backfill Kesari Cafe v2 columns & ops tables if missing
  const kesari = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get('kesari-cafe');
  if (kesari) {
    db.prepare('UPDATE menu_items SET cost_price = ROUND(price * 0.34) WHERE restaurant_id = ? AND (cost_price IS NULL OR cost_price = 0)').run(kesari.id);
    ensureOpsSeed(db, kesari.id, 'kesari-cafe', now);
  }

  // 2. Ember & Bun — Wood-Fired Pizza, Smash Burgers & Shakes
  const emberExists = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get('ember-and-bun');
  if (!emberExists) {
    const info = db
      .prepare(
        `INSERT INTO restaurants
         (slug, name, tagline, brand_color, cuisine_type, currency, address, phone, gstin, upi_id, upi_name, wa_owner_phone, created_at)
         VALUES (?, ?, ?, ?, ?, '₹', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'ember-and-bun',
        'Ember & Bun',
        'Wood-fired pizzas, smashed double burgers, loaded fries & thick shakes',
        '#E11D48',
        'Pizza, Burgers & Cafe',
        '82 Koramangala 4th Block, Bengaluru 560034',
        '9845011223',
        '29EMBER1234F1Z2',
        'emberandbun@upi',
        'Ember & Bun',
        '9845011223',
        now
      );
    seedEmberAndBunContent(db, Number(info.lastInsertRowid), now, true);
  }

  // 3. Nizam's Royal Biryani — Dum Biryani, Tandoor & Kebabs
  const nizamExists = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get('nizams-biryani');
  if (!nizamExists) {
    const info = db
      .prepare(
        `INSERT INTO restaurants
         (slug, name, tagline, brand_color, cuisine_type, currency, address, phone, gstin, upi_id, upi_name, wa_owner_phone, created_at)
         VALUES (?, ?, ?, ?, ?, '₹', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'nizams-biryani',
        "Nizam's Royal Biryani",
        'Slow-cooked saffron dum biryani, smoky tandoori chicken & melt-in-mouth kebabs',
        '#B45309',
        'Biryani, Tandoor & Kebabs',
        '21 Banjara Hills Road No. 12, Hyderabad 500034',
        '9849055667',
        '36NIZAM9876K1Z8',
        'nizamsbiryani@upi',
        "Nizam's Royal Biryani",
        '9849055667',
        now
      );
    seedNizamsBiryaniContent(db, Number(info.lastInsertRowid), now, true);
  }
}

// Idempotently ensure every showcase restaurant has its own Owner + Staff login accounts
export const DEFAULT_BRAND_USERS = [
  { slug: 'kesari-cafe', ownerEmail: 'owner@kesaricafe.demo', ownerName: 'Manish (Owner)', ownerPass: 'kesari123', staffEmail: 'kitchen@kesaricafe.demo', staffName: 'Raju (Kitchen & Staff)' },
  { slug: 'ember-and-bun', ownerEmail: 'owner@emberandbun.demo', ownerName: 'Aarav (Owner)', ownerPass: 'ember123', staffEmail: 'kitchen@emberandbun.demo', staffName: 'Kabir (Kitchen & Staff)' },
  { slug: 'nizams-biryani', ownerEmail: 'owner@nizamsbiryani.demo', ownerName: 'Farhan (Owner)', ownerPass: 'nizam123', staffEmail: 'kitchen@nizamsbiryani.demo', staffName: 'Salman (Kitchen & Staff)' },
];

function ensureShowcaseUsers(db) {
  const now = Date.now();
  const forceReset = process.env.RESET_DEMO_PASSWORDS === '1';
  const envOwnerPw = process.env.FORCE_DEMO_OWNER_PW === '1' && process.env.OWNER_INITIAL_PASSWORD && process.env.OWNER_INITIAL_PASSWORD.length >= 8
    ? process.env.OWNER_INITIAL_PASSWORD
    : null;

  for (const cfg of DEFAULT_BRAND_USERS) {
    const rest = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get(cfg.slug);
    if (!rest) continue;

    const ownerPass = envOwnerPw || cfg.ownerPass;
    const ownerRow = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cfg.ownerEmail);
    if (!ownerRow) {
      db.prepare(
        `INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
         VALUES (?, ?, ?, 'owner', ?, ?, ?)`
      ).run(rest.id, cfg.ownerEmail, cfg.ownerName, hashPassword(ownerPass), envOwnerPw ? 0 : 1, now);
    } else if (forceReset) {
      db.prepare('UPDATE users SET password_hash = ?, is_default_password = ? WHERE id = ?').run(
        hashPassword(ownerPass), envOwnerPw ? 0 : 1, ownerRow.id
      );
    }

    const staffRow = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cfg.staffEmail);
    if (!staffRow) {
      db.prepare(
        `INSERT INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
         VALUES (?, ?, ?, 'staff', ?, 1, ?)`
      ).run(rest.id, cfg.staffEmail, cfg.staffName, hashPassword('staff123'), now);
    } else if (forceReset) {
      db.prepare('UPDATE users SET password_hash = ?, is_default_password = 1 WHERE id = ?').run(
        hashPassword('staff123'), staffRow.id
      );
    }
  }
}

// Idempotently replace any legacy Hindi Devanagari labels in existing SQLite DBs with crisp Telugu
const TELUGU_CATS = {
  'Chai & Drinks': 'టీ & పానీయాలు',
  'Starters & Rolls': 'స్టార్టర్లు & రోల్స్',
  'Mains & Thalis': 'ప్రధాన వంటకాలు & థాలీ',
  'Desserts': 'డెజర్ట్‌లు',
  'Wood-Fired Pizzas': 'వుడ్-ఫైర్డ్ పిజ్జాలు',
  'Smash Burgers': 'స్మాష్ బర్గర్లు',
  'Sides & Fries': 'సైడ్స్ & ఫ్రైస్',
  'Thick Shakes & Desserts': 'థిక్ షేక్స్ & డెజర్ట్‌లు',
  'Royal Dum Biryanis': 'రాయల్ దమ్ బిర్యానీలు',
  'Tandoor & Kebabs': 'తందూరి & కబాబ్స్',
  'Curries & Breads': 'కర్రీలు & నాన్‌లు',
  'Coolers & Shahi Desserts': 'కూలర్స్ & షాహీ స్వీట్స్',
};
const TELUGU_DISHES = {
  'Masala chai': 'మసాలా చాయ్',
  'Sweet lassi': 'స్వీట్ లస్సీ',
  'Cold coffee': 'కోల్డ్ కాఫీ',
  'Nimbu soda': 'నిమ్మ సోడా',
  'Paneer tikka roll': 'పనీర్ టిక్కా రోల్',
  'Tomato shorba': 'టమాటో షోర్బా',
  'Samosa chaat': 'సమోసా చాట్',
  'Crispy masala fries': 'క్రిస్పీ మసాలా ఫ్రైస్',
  'Veg thali': 'వెజ్ థాలీ',
  'Dal tadka combo': 'దాల్ తడ్కా కాంబో',
  'Veg dum biryani': 'వెజ్ దమ్ బిర్యానీ',
  'Butter chicken & naan': 'బటర్ చికెన్ & నాన్',
  'Malai kulfi': 'మలై కుల్ఫీ',
  'Gulab jamun': 'గులాబ్ జామూన్',
  'Kesari phirni': 'కేసరి ఫిర్నీ',
  'Classic Margherita': 'క్లాసిక్ మార్గరీటా',
  'Double Pepperoni Blaze': 'డబుల్ పెపరోని పిజ్జా',
  'Smoky BBQ Chicken Pizza': 'స్మోకీ బీబీక్యూ చికెన్ పిజ్జా',
  'Farmhouse Truffle Veg': 'ఫార్మ్‌హౌస్ వెజ్ పిజ్జా',
  'Double Smash Beef/Lamb': 'డబుల్ స్మాష్ బర్గర్',
  'Nashville Crispy Chicken': 'క్రిస్పీ చికెన్ బర్గర్',
  'Truffle Mushroom Melt': 'ట్రఫుల్ మష్రూమ్ బర్గర్',
  'Cheesy Loaded Fries': 'చీజీ లోడెడ్ ఫ్రైస్',
  'Stuffed Garlic Bread': 'స్టఫ్డ్ గార్లిక్ బ్రెడ్',
  'Classic Peri-Peri Fries': 'పెరీ-పెరీ ఫ్రైస్',
  'Oreo Crunch Shake': 'ఓరియో క్రంచ్ షేక్',
  'Iced Peach Tea': 'ఐస్‌డ్ పీచ్ టీ',
  'Sizzling Brownie Sundae': 'సిజ్లింగ్ బ్రౌనీ సండే',
  'Hyderabadi Chicken Dum Biryani': 'హైదరాబాదీ చికెన్ దమ్ బిర్యానీ',
  'Nizami Mutton Dum Biryani': 'నిజామీ మటన్ దమ్ బిర్యానీ',
  'Family Chicken Bucket Biryani': 'ఫ్యామిలీ చికెన్ బకెట్ బిర్యానీ',
  'Subz Zafrani Dum Biryani': 'వెజ్ జాఫ్రానీ దమ్ బిర్యానీ',
  'Charcoal Tandoori Chicken': 'తందూరి చికెన్',
  'Murgh Angara Tikka': 'ముర్గ్ అంగారా టిక్కా',
  'Mutton Seekh Kebab': 'మటన్ సీఖ్ కబాబ్',
  'Old Delhi Butter Chicken': 'బటర్ చికెన్',
  'Butter Garlic Naan': 'బటర్ గార్లిక్ నాన్',
  'Mint Virgin Mojito': 'మింట్ వర్జిన్ మొజిటో',
  'Double Ka Meetha': 'డబుల్ కా మీఠా',
  'Sweet Punjabi Lassi': 'స్వీట్ పంజాబీ లస్సీ',
};
function migrateHindiToTelugu(db) {
  const updCat = db.prepare('UPDATE categories SET name_hi = ? WHERE name = ?');
  for (const [en, te] of Object.entries(TELUGU_CATS)) updCat.run(te, en);
  const updDish = db.prepare('UPDATE menu_items SET name_hi = ? WHERE name = ?');
  for (const [en, te] of Object.entries(TELUGU_DISHES)) updDish.run(te, en);
  // Catch any stray custom rows containing Devanagari
  db.prepare("UPDATE categories SET name_hi = '' WHERE name_hi GLOB '*[अ-ह]*'").run();
  db.prepare("UPDATE menu_items SET name_hi = '' WHERE name_hi GLOB '*[अ-ह]*'").run();
}

function ensureOpsSeed(db, rid, slug, now) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const rawCount = db.prepare('SELECT COUNT(*) AS c FROM raw_materials WHERE restaurant_id = ?').get(rid).c;
  if (rawCount === 0) {
    const ins = db.prepare(
      'INSERT INTO raw_materials (restaurant_id, name, unit, qty, reorder_level, unit_cost, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const mats =
      slug === 'ember-and-bun'
        ? [
            ['Mozzarella Cheese Block', 'kg', 14, 5, 420],
            ['00 Pizza Flour', 'kg', 28, 10, 75],
            ['Brioche Burger Buns', 'pcs', 42, 20, 14],
            ['San Marzano Tomato Sauce', 'L', 9, 4, 210],
            ['Frozen French Fries', 'kg', 3.5, 6, 130], // low!
            ['Chicken Breast Fillet', 'kg', 11, 5, 290],
            ['Vanilla Ice Cream Tub', 'L', 6, 3, 240],
          ]
        : slug === 'nizams-biryani'
        ? [
            ['Aged Basmati Rice', 'kg', 38, 15, 115],
            ['Fresh Chicken (Curry Cut)', 'kg', 16, 8, 240],
            ['Mutton Bone-In', 'kg', 4.5, 6, 680], // low!
            ['Pure Desi Ghee', 'kg', 7, 3, 620],
            ['Kashmiri Saffron Strands', 'g', 18, 10, 320],
            ['Hung Curd (Dahi)', 'kg', 12, 5, 110],
            ['Fried Onions (Birista)', 'kg', 6, 3, 260],
          ]
        : [
            ['Full-Cream Milk', 'L', 24, 10, 62],
            ['Fresh Paneer Block', 'kg', 6.5, 4, 340],
            ['Assam Tea Dust', 'kg', 2.2, 3, 420], // low!
            ['Whole Wheat Atta', 'kg', 18, 8, 46],
            ['Aged Basmati Rice', 'kg', 12, 6, 110],
            ['Butter Block', 'kg', 4, 2, 540],
          ];
    for (const [n, u, q, rl, c] of mats) ins.run(rid, n, u, q, rl, c, now);
  }

  const expCount = db.prepare('SELECT COUNT(*) AS c FROM expenses WHERE restaurant_id = ?').get(rid).c;
  if (expCount === 0) {
    const ins = db.prepare(
      'INSERT INTO expenses (restaurant_id, expense_date, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const items =
      slug === 'ember-and-bun'
        ? [
            [todayStr, 'Dairy & Cheese', 4200, 'Morning mozzarella & cream delivery'],
            [todayStr, 'Gas & Power', 1850, 'Deck oven gas refill'],
            [todayStr, 'Packaging', 1450, 'Kraft pizza boxes & burger wraps'],
          ]
        : slug === 'nizams-biryani'
        ? [
            [todayStr, 'Meat & Poultry', 7600, 'Morning chicken & mutton butcher bill'],
            [todayStr, 'Spices & Ghee', 2950, 'Saffron, elaichi & pure ghee'],
            [todayStr, 'Packaging', 1800, 'Foil handis & bucket containers'],
          ]
        : [
            [todayStr, 'Dairy & Fresh', 2150, 'Morning milk, dahi & paneer'],
            [todayStr, 'Packaging', 820, 'Kulhad cups & parcel bags'],
            [todayStr, 'Gas & Power', 1200, 'Commercial LPG cylinder'],
          ];
    for (const [dt, cat, amt, note] of items) ins.run(rid, dt, cat, amt, note, now - 3600_000);
  }

  const resCount = db.prepare('SELECT COUNT(*) AS c FROM reservations WHERE restaurant_id = ?').get(rid).c;
  if (resCount === 0) {
    const ins = db.prepare(
      'INSERT INTO reservations (restaurant_id, guest_name, guest_phone, party_size, table_number, slot_time, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    ins.run(rid, 'Kabir Malhotra', '9820445566', 4, 4, '19:30', 'confirmed', 'Window / corner booth preferred', now - 7200_000);
    ins.run(rid, 'Sana Mirza', '9811778899', 6, 8, '20:15', 'confirmed', 'Birthday cake — please dim lights', now - 3600_000);
    ins.run(rid, 'Arjun Nair', '9845332211', 2, 2, '21:00', 'confirmed', 'Anniversary dinner', now - 1800_000);
  }

  const waitCount = db.prepare('SELECT COUNT(*) AS c FROM waitlist WHERE restaurant_id = ?').get(rid).c;
  if (waitCount === 0) {
    const ins = db.prepare(
      'INSERT INTO waitlist (restaurant_id, token_no, guest_name, guest_phone, party_size, est_wait_mins, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    ins.run(rid, 1, 'Riya & Friends', '9820991100', 4, 10, 'waiting', now - 6 * 60_000);
    ins.run(rid, 2, 'Devansh Patel', '9819223344', 2, 18, 'waiting', now - 2 * 60_000);
  }

  const loyCount = db.prepare('SELECT COUNT(*) AS c FROM loyalty_wallets WHERE restaurant_id = ?').get(rid).c;
  if (loyCount === 0) {
    const ins = db.prepare(
      'INSERT INTO loyalty_wallets (restaurant_id, phone, name, points, visits, total_spent, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    ins.run(rid, '9876012345', 'Ananya S.', 140, 7, 2840, now - 3 * 3600_000);
    ins.run(rid, '9811098765', 'Rohan K.', 85, 4, 1720, now - 86400_000);
    ins.run(rid, '9820112233', 'Priya M.', 45, 2, 910, now - 120_000);
  }

  const shiftCount = db.prepare('SELECT COUNT(*) AS c FROM staff_shifts WHERE restaurant_id = ?').get(rid).c;
  if (shiftCount === 0) {
    const ins = db.prepare(
      'INSERT INTO staff_shifts (restaurant_id, user_name, role, clock_in, clock_out, shift_date) VALUES (?, ?, ?, ?, ?, ?)'
    );
    ins.run(rid, 'Raju Verma', slug === 'ember-and-bun' ? 'Pizza Chef' : slug === 'nizams-biryani' ? 'Biryani Ustad' : 'Head Chef', now - 5 * 3600_000, null, todayStr);
    ins.run(rid, 'Sameer Khan', 'Floor Captain', now - 4 * 3600_000, null, todayStr);
    ins.run(rid, 'Pooja Rao', 'Cashier & Bar', now - 3 * 3600_000, null, todayStr);
  }
}

export function seedRestaurantContent(db, rid, now = Date.now(), withHistory = false) {
  const zones = [
    [1, 'Indoor Window', 'Indoor', 2],
    [2, 'Indoor Booth', 'Indoor', 4],
    [3, 'Center Table', 'AC Hall', 4],
    [4, 'AC Corner', 'AC Hall', 6],
    [5, 'Patio 1', 'Outdoor', 2],
    [6, 'Patio 2', 'Outdoor', 4],
    [7, 'Signature Table', 'AC Hall', 4],
    [8, 'Family Table', 'Indoor', 6],
  ];
  const insertTable = db.prepare(
    'INSERT OR IGNORE INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const [num, label, zone, seats] of zones) insertTable.run(rid, num, label, zone, seats, 'free');

  const catDefs = [
    ['Chai & Drinks', 'టీ & పానీయాలు', 1],
    ['Starters & Rolls', 'స్టార్టర్లు & రోల్స్', 2],
    ['Mains & Thalis', 'ప్రధాన వంటకాలు & థాలీ', 3],
    ['Desserts', 'డెజర్ట్‌లు', 4],
  ];
  const insertCat = db.prepare('INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)');
  const catIds = {};
  for (const [name, nameHi, order] of catDefs) {
    catIds[name] = Number(insertCat.run(rid, name, nameHi, order).lastInsertRowid);
  }

  const MODS = {
    chai: [
      { group: 'Size', type: 'single', required: true, options: [{ label: 'Kulhad Regular', price: 0 }, { label: 'Large Kulhad', price: 20 }] },
      { group: 'Sugar', type: 'single', required: false, options: [{ label: 'Regular Sugar', price: 0 }, { label: 'Less Sugar', price: 0 }, { label: 'No Sugar', price: 0 }] },
      { group: 'Add-ons', type: 'multi', required: false, options: [{ label: 'Extra Ginger & Elaichi', price: 10 }, { label: 'Bun Maska Side', price: 45 }] },
    ],
    roll: [
      { group: 'Size', type: 'single', required: true, options: [{ label: 'Single Roll', price: 0 }, { label: 'Jumbo Double Filling', price: 60 }] },
      { group: 'Preference', type: 'multi', required: false, options: [{ label: 'Extra Cheese', price: 30 }, { label: 'Extra Mint Chutney', price: 15 }, { label: 'Jain (No Onion/Garlic)', price: 0 }, { label: 'Make it Spicy', price: 0 }] },
    ],
    thali: [
      { group: 'Bread Choice', type: 'single', required: true, options: [{ label: 'Garlic Naan', price: 0 }, { label: 'Butter Roti (2 pcs)', price: 0 }, { label: 'Lachha Paratha', price: 20 }] },
      { group: 'Add-ons', type: 'multi', required: false, options: [{ label: 'Extra Raita', price: 25 }, { label: 'Roasted Papad', price: 20 }, { label: 'Sweet Lassi Glass', price: 75 }] },
    ],
    biryani: [
      { group: 'Portion', type: 'single', required: true, options: [{ label: 'Regular Handi', price: 0 }, { label: 'Family Share (Serves 2)', price: 180 }] },
      { group: 'Add-ons', type: 'multi', required: false, options: [{ label: 'Extra Mirchi Salan', price: 20 }, { label: 'Boondi Raita', price: 30 }, { label: 'Less Spicy', price: 0 }] },
    ],
    cold: [
      { group: 'Style', type: 'single', required: false, options: [{ label: 'Chilled Regular', price: 0 }, { label: 'With Vanilla Ice Cream', price: 40 }] },
      { group: 'Sugar', type: 'single', required: false, options: [{ label: 'Regular', price: 0 }, { label: 'Less Sweet', price: 0 }] },
    ],
    chaat: [
      { group: 'Spice', type: 'single', required: false, options: [{ label: 'Medium Tangy', price: 0 }, { label: 'Extra Spicy', price: 0 }, { label: 'No Onion', price: 0 }] },
      { group: 'Add-ons', type: 'multi', required: false, options: [{ label: 'Extra Dahi & Sev', price: 20 }] },
    ],
    dessert: [
      { group: 'Serve', type: 'single', required: false, options: [{ label: 'Classic', price: 0 }, { label: 'Warm with Rabri', price: 45 }] },
    ],
  };

  const dishes = [
    ['Chai & Drinks', 'Masala chai', 'మసాలా చాయ్', 'Fresh ginger, cardamom & Assam tea simmered in a clay kulhad.', 40, 12, 1, 1, 'none', 'bar', '/images/masala-chai.jpg', 120, 1, 4, MODS.chai, 'Samosa chaat,Paneer tikka roll'],
    ['Chai & Drinks', 'Sweet lassi', 'స్వీట్ లస్సీ', 'Creamy churned Punjabi yogurt topped with pistachios & saffron.', 90, 26, 1, 1, 'none', 'bar', '/images/sweet-lassi.svg', 35, 2, 4, MODS.cold, 'Veg thali,Paneer tikka roll'],
    ['Chai & Drinks', 'Cold coffee', 'కోల్డ్ కాఫీ', 'Thick whipped cafe-style cold coffee with light cocoa drizzle.', 130, 38, 1, 0, 'none', 'bar', '/images/cold-coffee.svg', 40, 3, 5, MODS.cold, 'Crispy masala fries,Samosa chaat'],
    ['Chai & Drinks', 'Nimbu soda', 'నిమ్మ సోడా', 'Chilled fresh lime cooler with black salt & roasted cumin.', 60, 14, 1, 0, 'none', 'bar', '/images/sweet-lassi.svg', 50, 4, 3, MODS.cold, 'Crispy masala fries'],

    ['Starters & Rolls', 'Paneer tikka roll', 'పనీర్ టిక్కా రోల్', 'Smoky charred paneer wrapped in flaky paratha with mint chutney.', 180, 62, 1, 1, 'medium', 'kitchen', '/images/paneer-tikka-roll.jpg', 28, 1, 10, MODS.roll, 'Masala chai,Sweet lassi'],
    ['Starters & Rolls', 'Tomato shorba', 'టమాటో షోర్బా', 'Slow-roasted tomato broth finished with cream & crisp croutons.', 120, 36, 1, 0, 'mild', 'kitchen', '/images/tomato-shorba.svg', 24, 2, 7, [], 'Veg thali,Paneer tikka roll'],
    ['Starters & Rolls', 'Samosa chaat', 'సమోసా చాట్', 'Crushed crisp samosa layered with dahi, tamarind, mint & sev.', 110, 34, 1, 1, 'medium', 'kitchen', '/images/samosa-chaat.svg', 30, 3, 6, MODS.chaat, 'Masala chai,Sweet lassi'],
    ['Starters & Rolls', 'Crispy masala fries', 'క్రిస్పీ మసాలా ఫ్రైస్', 'Golden skin-on fries tossed in tangy house spice blend.', 115, 32, 1, 0, 'spicy', 'kitchen', '/images/crispy-fries.svg', 45, 4, 8, MODS.chaat, 'Cold coffee,Nimbu soda'],

    ['Mains & Thalis', 'Veg thali', 'వెజ్ థాలీ', 'Dal makhani, paneer masala, jeera rice, garlic naan, raita & pickle.', 260, 92, 1, 1, 'medium', 'kitchen', '/images/veg-thali.jpg', 22, 1, 14, MODS.thali, 'Sweet lassi,Malai kulfi'],
    ['Mains & Thalis', 'Dal tadka combo', 'దాల్ తడ్కా కాంబో', 'Yellow dal tempered with garlic ghee, served with jeera rice.', 190, 58, 1, 0, 'mild', 'kitchen', '/images/veg-thali.jpg', 26, 4, 12, MODS.thali, 'Masala chai,Gulab jamun'],
    ['Mains & Thalis', 'Veg dum biryani', 'వెజ్ దమ్ బిర్యానీ', 'Fragrant saffron basmati layered with spiced veggies & mint raita.', 240, 82, 1, 1, 'medium', 'biryani', '/images/veg-biryani.svg', 18, 2, 15, MODS.biryani, 'Sweet lassi,Gulab jamun'],
    ['Mains & Thalis', 'Butter chicken & naan', 'బటర్ చికెన్ & నాన్', 'Velvety tomato-cashew gravy with smoky chicken & butter naan.', 320, 128, 0, 1, 'mild', 'kitchen', '/images/butter-chicken.svg', 15, 3, 16, MODS.thali, 'Sweet lassi,Gulab jamun'],

    ['Desserts', 'Malai kulfi', 'మలై కుల్ఫీ', 'Dense traditional kulfi with saffron, almond & green cardamom.', 95, 28, 1, 1, 'none', 'bar', '/images/malai-kulfi.svg', 20, 1, 2, [], 'Masala chai'],
    ['Desserts', 'Gulab jamun', 'గులాబ్ జామూన్', 'Warm khoya dumplings soaked in rose-cardamom sugar syrup.', 85, 24, 1, 1, 'none', 'bar', '/images/gulab-jamun.svg', 32, 2, 3, MODS.dessert, 'Masala chai'],
    ['Desserts', 'Kesari phirni', 'కేసరి ఫిర్నీ', 'Slow-cooked saffron rice pudding chilled in earthen bowls.', 105, 35, 1, 0, 'none', 'bar', '/images/malai-kulfi.svg', 4, 3, 2, [], 'Masala chai'],
  ];

  const insertDish = db.prepare(
    `INSERT INTO menu_items
     (restaurant_id, category_id, name, name_hi, description, price, cost_price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order, prep_mins, modifiers_json, pairs_with)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  );
  const dishRows = [];
  for (const d of dishes) {
    const [cat, name, nameHi, desc, price, cost, isVeg, isPop, spice, station, img, stock, order, prep, mods, pairs] = d;
    const info = insertDish.run(rid, catIds[cat], name, nameHi, desc, price, cost, isVeg, isPop, spice, station, img, stock, order, prep, JSON.stringify(mods), pairs);
    dishRows.push({ id: Number(info.lastInsertRowid), name, price, station });
  }

  const insertPromo = db.prepare('INSERT OR IGNORE INTO promos (restaurant_id, code, label, type, value, min_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)');
  insertPromo.run(rid, 'WELCOME10', '10% off orders above ₹250', 'percent', 10, 250);
  insertPromo.run(rid, 'CHAI20', 'Flat ₹20 off chai & snacks above ₹150', 'flat', 20, 150);

  if (!withHistory) return;

  seedOrdersAndReviews(db, rid, 'KC', dishRows, [
    [['Masala chai', 2], ['Paneer tikka roll', 1]],
    [['Veg thali', 2], ['Sweet lassi', 2]],
    [['Veg dum biryani', 1], ['Cold coffee', 2], ['Gulab jamun', 1]],
    [['Butter chicken & naan', 1], ['Masala chai', 2]],
    [['Samosa chaat', 2], ['Masala chai', 3]],
    [['Tomato shorba', 2], ['Veg thali', 1], ['Malai kulfi', 2]],
    [['Crispy masala fries', 1], ['Cold coffee', 2]],
  ], [
    [7, [['Masala chai', 2], ['Paneer tikka roll', 1, 'Extra mint chutney']], 'new', 'Priya', '9820112233', 1, 'dine_in'],
    [3, [['Veg thali', 1], ['Sweet lassi', 2]], 'cooking', 'Aarav', '', 0, 'dine_in'],
    [5, [['Malai kulfi', 2]], 'ready', 'Neha', '9811223344', 1, 'takeaway'],
  ], 'Kesari Cafe', 'kesari-cafe', now);

  ensureOpsSeed(db, rid, 'kesari-cafe', now);
}

export function seedEmberAndBunContent(db, rid, now = Date.now(), withHistory = false) {
  const zones = [
    [1, 'Window Counter 1', 'Cafe Front', 2],
    [2, 'Window Counter 2', 'Cafe Front', 2],
    [3, 'Booth A', 'Main Lounge', 4],
    [4, 'Booth B', 'Main Lounge', 4],
    [5, 'Center Quad', 'Main Lounge', 4],
    [6, 'High Top 1', 'Bar Side', 4],
    [7, 'Pizza Counter View', 'Open Kitchen', 4],
    [8, 'Squad Table', 'Main Lounge', 6],
    [9, 'Patio Lights 1', 'Outdoor', 4],
    [10, 'Patio Lights 2', 'Outdoor', 4],
  ];
  const insertTable = db.prepare('INSERT OR IGNORE INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, ?, ?)');
  for (const [num, label, zone, seats] of zones) insertTable.run(rid, num, label, zone, seats, 'free');

  const catDefs = [
    ['Wood-Fired Pizzas', 'వుడ్-ఫైర్డ్ పిజ్జాలు', 1],
    ['Smash Burgers', 'స్మాష్ బర్గర్లు', 2],
    ['Sides & Fries', 'సైడ్స్ & ఫ్రైస్', 3],
    ['Thick Shakes & Desserts', 'థిక్ షేక్స్ & డెజర్ట్‌లు', 4],
  ];
  const insertCat = db.prepare('INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)');
  const catIds = {};
  for (const [n, nh, o] of catDefs) catIds[n] = Number(insertCat.run(rid, n, nh, o).lastInsertRowid);

  const PIZZA_MODS = [
    { group: 'Size & Crust', type: 'single', required: true, options: [{ label: '7" Personal Classic', price: 0 }, { label: '10" Medium Hand-Tossed', price: 110 }, { label: '12" Large Thin Crust', price: 210 }, { label: '10" Cheese Burst Upgrade', price: 180 }] },
    { group: 'Extra Toppings', type: 'multi', required: false, options: [{ label: 'Extra Mozzarella', price: 55 }, { label: 'Jalapeños & Olives', price: 40 }, { label: 'Roasted Garlic Dip', price: 35 }, { label: 'Chilli Honey Drizzle', price: 30 }] },
  ];
  const BURGER_MODS = [
    { group: 'Patty Stack', type: 'single', required: true, options: [{ label: 'Single Smashed', price: 0 }, { label: 'Double Smashed (+Cheese)', price: 85 }] },
    { group: 'Make it a Meal', type: 'single', required: false, options: [{ label: 'Burger Only', price: 0 }, { label: 'Combo: Fries + Iced Tea', price: 119 }, { label: 'Mega Combo: Loaded Fries + Shake', price: 199 }] },
    { group: 'Add-ons', type: 'multi', required: false, options: [{ label: 'Caramelized Onions', price: 25 }, { label: 'Extra Cheddar Slice', price: 30 }, { label: 'Truffle Mayo Dip', price: 40 }] },
  ];
  const FRIES_MODS = [
    { group: 'Seasoning', type: 'single', required: false, options: [{ label: 'Classic Salted', price: 0 }, { label: 'Peri-Peri Spice', price: 20 }, { label: 'Cheesy Jalapeño Melt', price: 50 }] },
  ];
  const SHAKE_MODS = [
    { group: 'Topping', type: 'single', required: false, options: [{ label: 'Regular Glass', price: 0 }, { label: 'Whipped Cream + Brownie Crumb', price: 45 }] },
  ];

  const dishes = [
    ['Wood-Fired Pizzas', 'Classic Margherita', 'క్లాసిక్ మార్గరీటా', 'San Marzano tomato base, fresh buffalo mozzarella & garden basil.', 279, 86, 1, 1, 'none', 'pizza_oven', '/images/margherita-pizza.svg', 35, 1, 11, PIZZA_MODS, 'Stuffed Garlic Bread,Iced Peach Tea'],
    ['Wood-Fired Pizzas', 'Double Pepperoni Blaze', 'డబుల్ పెపరోని పిజ్జా', 'Crisp cupped chicken pepperoni, aged mozzarella & chilli honey.', 399, 142, 0, 1, 'medium', 'pizza_oven', '/images/pepperoni-pizza.svg', 24, 2, 12, PIZZA_MODS, 'Cheesy Loaded Fries,Oreo Crunch Shake'],
    ['Wood-Fired Pizzas', 'Smoky BBQ Chicken Pizza', 'స్మోకీ బీబీక్యూ చికెన్ పిజ్జా', 'Hickory BBQ pulled chicken, red onion rings & smoked cheddar.', 379, 134, 0, 1, 'mild', 'pizza_oven', '/images/bbq-chicken-pizza.svg', 22, 3, 12, PIZZA_MODS, 'Stuffed Garlic Bread,Iced Peach Tea'],
    ['Wood-Fired Pizzas', 'Farmhouse Truffle Veg', 'ఫార్మ్‌హౌస్ వెజ్ పిజ్జా', 'Charred mushrooms, peppers, olives, sweet corn & truffle oil.', 339, 108, 1, 0, 'mild', 'pizza_oven', '/images/margherita-pizza.svg', 28, 4, 11, PIZZA_MODS, 'Cheesy Loaded Fries'],

    ['Smash Burgers', 'Double Smash Beef/Lamb', 'డబుల్ స్మాష్ బర్గర్', 'Crispy lacy-edge smashed patties, double cheddar, pickles & house sauce.', 289, 112, 0, 1, 'mild', 'grill', '/images/smash-burger.svg', 26, 1, 9, BURGER_MODS, 'Cheesy Loaded Fries,Oreo Crunch Shake'],
    ['Smash Burgers', 'Nashville Crispy Chicken', 'క్రిస్పీ చికెన్ బర్గర్', 'Buttermilk fried chicken thigh, slaw, jalapeños & smoky chipotle mayo.', 249, 88, 0, 1, 'spicy', 'grill', '/images/crispy-chicken-burger.svg', 30, 2, 9, BURGER_MODS, 'Classic Peri-Peri Fries,Iced Peach Tea'],
    ['Smash Burgers', 'Truffle Mushroom Melt', 'ట్రఫుల్ మష్రూమ్ బర్గర్', 'Grilled portobello patty, Swiss melt, caramelized onions & garlic aioli.', 229, 76, 1, 0, 'mild', 'grill', '/images/smash-burger.svg', 20, 3, 8, BURGER_MODS, 'Iced Peach Tea'],

    ['Sides & Fries', 'Cheesy Loaded Fries', 'చీజీ లోడెడ్ ఫ్రైస్', 'Crinkle-cut fries smothered in cheddar sauce, jalapeños & herbs.', 179, 48, 1, 1, 'medium', 'grill', '/images/loaded-fries.svg', 40, 1, 6, FRIES_MODS, 'Classic Margherita,Oreo Crunch Shake'],
    ['Sides & Fries', 'Stuffed Garlic Bread', 'స్టఫ్డ్ గార్లిక్ బ్రెడ్', 'Wood-fired herb butter dough filled with molten mozzarella & corn.', 159, 44, 1, 1, 'none', 'pizza_oven', '/images/garlic-bread.svg', 32, 2, 7, [], 'Classic Margherita,Double Pepperoni Blaze'],
    ['Sides & Fries', 'Classic Peri-Peri Fries', 'పెరీ-పెరీ ఫ్రైస్', 'Crisp golden fries dusted in fiery African bird-eye spice.', 129, 32, 1, 0, 'spicy', 'grill', '/images/crispy-fries.svg', 48, 3, 5, FRIES_MODS, 'Nashville Crispy Chicken'],

    ['Thick Shakes & Desserts', 'Oreo Crunch Shake', 'ఓరియో క్రంచ్ షేక్', 'Hand-spun vanilla gelato blended with roasted Oreo cookies.', 189, 54, 1, 1, 'none', 'bar', '/images/oreo-shake.svg', 34, 1, 4, SHAKE_MODS, 'Double Smash Beef/Lamb,Cheesy Loaded Fries'],
    ['Thick Shakes & Desserts', 'Iced Peach Tea', 'ఐస్‌డ్ పీచ్ టీ', 'Cold-brewed Assam tea infused with peach puree & fresh mint.', 119, 26, 1, 0, 'none', 'bar', '/images/iced-peach-tea.svg', 45, 2, 3, [], 'Smoky BBQ Chicken Pizza'],
    ['Thick Shakes & Desserts', 'Sizzling Brownie Sundae', 'సిజ్లింగ్ బ్రౌనీ సండే', 'Warm dark chocolate fudge brownie topped with vanilla scoop & hot ganache.', 219, 64, 1, 1, 'none', 'bar', '/images/brownie-sundae.svg', 18, 3, 5, [], 'Oreo Crunch Shake'],
  ];

  const insertDish = db.prepare(
    `INSERT INTO menu_items
     (restaurant_id, category_id, name, name_hi, description, price, cost_price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order, prep_mins, modifiers_json, pairs_with)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  );
  const dishRows = [];
  for (const d of dishes) {
    const [cat, name, nameHi, desc, price, cost, isVeg, isPop, spice, station, img, stock, order, prep, mods, pairs] = d;
    const info = insertDish.run(rid, catIds[cat], name, nameHi, desc, price, cost, isVeg, isPop, spice, station, img, stock, order, prep, JSON.stringify(mods), pairs);
    dishRows.push({ id: Number(info.lastInsertRowid), name, price, station });
  }

  const insertPromo = db.prepare('INSERT OR IGNORE INTO promos (restaurant_id, code, label, type, value, min_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)');
  insertPromo.run(rid, 'PIZZA20', '20% off pizza orders above ₹499', 'percent', 20, 499);
  insertPromo.run(rid, 'COMBO50', 'Flat ₹50 off burger + shake combos', 'flat', 50, 350);

  if (!withHistory) return;

  seedOrdersAndReviews(db, rid, 'EB', dishRows, [
    [['Classic Margherita', 1], ['Stuffed Garlic Bread', 1], ['Iced Peach Tea', 2]],
    [['Double Smash Beef/Lamb', 2], ['Cheesy Loaded Fries', 1], ['Oreo Crunch Shake', 2]],
    [['Double Pepperoni Blaze', 1], ['Classic Peri-Peri Fries', 1], ['Iced Peach Tea', 2]],
    [['Nashville Crispy Chicken', 2], ['Oreo Crunch Shake', 1], ['Sizzling Brownie Sundae', 1]],
    [['Smoky BBQ Chicken Pizza', 1], ['Cheesy Loaded Fries', 1]],
    [['Farmhouse Truffle Veg', 1], ['Stuffed Garlic Bread', 1], ['Sizzling Brownie Sundae', 1]],
  ], [
    [7, [['Double Pepperoni Blaze', 1, '10" Cheese Burst Upgrade'], ['Oreo Crunch Shake', 2]], 'new', 'Karan', '9820112233', 1, 'dine_in'],
    [3, [['Nashville Crispy Chicken', 2, 'Combo: Fries + Iced Tea'], ['Cheesy Loaded Fries', 1]], 'cooking', 'Diya', '', 0, 'takeaway'],
    [5, [['Classic Margherita', 1], ['Stuffed Garlic Bread', 1]], 'ready', 'Zoya', '9811223344', 1, 'delivery'],
  ], 'Ember & Bun', 'ember-and-bun', now);

  ensureOpsSeed(db, rid, 'ember-and-bun', now);
}

export function seedNizamsBiryaniContent(db, rid, now = Date.now(), withHistory = false) {
  const zones = [
    [1, 'Royal Diwan 1', 'Family Hall', 4],
    [2, 'Royal Diwan 2', 'Family Hall', 6],
    [3, 'Charminar Booth 1', 'AC Dining', 4],
    [4, 'Charminar Booth 2', 'AC Dining', 4],
    [5, 'Tandoor View 1', 'Open Grill', 2],
    [6, 'Tandoor View 2', 'Open Grill', 4],
    [7, 'Nizam Suite Table', 'Family Hall', 8],
    [8, 'Couple Corner', 'AC Dining', 2],
    [9, 'Terrace Lantern 1', 'Outdoor', 4],
    [10, 'Terrace Lantern 2', 'Outdoor', 4],
  ];
  const insertTable = db.prepare('INSERT OR IGNORE INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, ?, ?)');
  for (const [num, label, zone, seats] of zones) insertTable.run(rid, num, label, zone, seats, 'free');

  const catDefs = [
    ['Royal Dum Biryanis', 'రాయల్ దమ్ బిర్యానీలు', 1],
    ['Tandoor & Kebabs', 'తందూరి & కబాబ్స్', 2],
    ['Curries & Breads', 'కర్రీలు & నాన్‌లు', 3],
    ['Coolers & Shahi Desserts', 'కూలర్స్ & షాహీ స్వీట్స్', 4],
  ];
  const insertCat = db.prepare('INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)');
  const catIds = {};
  for (const [n, nh, o] of catDefs) catIds[n] = Number(insertCat.run(rid, n, nh, o).lastInsertRowid);

  const BIRYANI_MODS = [
    { group: 'Handi Portion', type: 'single', required: true, options: [{ label: 'Single Serve', price: 0 }, { label: 'Full Plate (Serves 2)', price: 180 }, { label: 'Family Handi (Serves 4)', price: 420 }, { label: 'Jumbo Party Bucket (Serves 6)', price: 690 }] },
    { group: 'Spice Level', type: 'single', required: false, options: [{ label: 'Classic Hyderabadi', price: 0 }, { label: 'Double Masala Spicy', price: 0 }, { label: 'Mild Family Style', price: 0 }] },
    { group: 'Accompaniments', type: 'multi', required: false, options: [{ label: 'Extra Boiled Egg (2 pcs)', price: 35 }, { label: 'Mirchi Ka Salan', price: 30 }, { label: 'Extra Burhani Raita', price: 35 }] },
  ];
  const TANDOOR_MODS = [
    { group: 'Portion', type: 'single', required: true, options: [{ label: 'Half (4 pcs)', price: 0 }, { label: 'Full (8 pcs)', price: 240 }] },
    { group: 'Finish', type: 'multi', required: false, options: [{ label: 'Extra Butter Brush', price: 25 }, { label: 'Mint Chutney & Onion Salad', price: 15 }] },
  ];
  const CURRY_MODS = [
    { group: 'Bread Pairing', type: 'single', required: false, options: [{ label: 'Curry Only', price: 0 }, { label: 'With 2 Butter Garlic Naan', price: 95 }, { label: 'With Jeera Rice', price: 120 }] },
  ];

  const dishes = [
    ['Royal Dum Biryanis', 'Hyderabadi Chicken Dum Biryani', 'హైదరాబాదీ చికెన్ దమ్ బిర్యానీ', 'Saffron-layered aged basmati sealed under dough with marinated bone-in chicken.', 299, 108, 0, 1, 'medium', 'biryani', '/images/chicken-dum-biryani.svg', 42, 1, 16, BIRYANI_MODS, 'Tandoori Chicken,Mint Virgin Mojito'],
    ['Royal Dum Biryanis', 'Nizami Mutton Dum Biryani', 'నిజామీ మటన్ దమ్ బిర్యానీ', 'Slow-braised tender goat shanks, saffron ghee, birista & fresh mint.', 399, 168, 0, 1, 'medium', 'biryani', '/images/mutton-dum-biryani.svg', 24, 2, 18, BIRYANI_MODS, 'Mutton Seekh Kebab,Double Ka Meetha'],
    ['Royal Dum Biryanis', 'Family Chicken Bucket Biryani', 'ఫ్యామిలీ చికెన్ బకెట్ బిర్యానీ', 'Hot steaming bucket for 4–5 guests with eggs, raita, salan & sweet.', 899, 340, 0, 1, 'medium', 'biryani', '/images/family-biryani-bucket.svg', 14, 3, 20, [], 'Tandoori Chicken,Double Ka Meetha'],
    ['Royal Dum Biryanis', 'Subz Zafrani Dum Biryani', 'వెజ్ జాఫ్రానీ దమ్ బిర్యానీ', 'Paneer cubes, baby potatoes & spiced garden veggies in saffron basmati.', 249, 84, 1, 0, 'mild', 'biryani', '/images/veg-biryani.svg', 26, 4, 14, BIRYANI_MODS, 'Mint Virgin Mojito,Gulab jamun'],

    ['Tandoor & Kebabs', 'Charcoal Tandoori Chicken', 'తందూరి చికెన్', 'Overnight yogurt-chilli marinated chicken roasted over glowing coal.', 329, 126, 0, 1, 'spicy', 'tandoor', '/images/tandoori-chicken.svg', 28, 1, 14, TANDOOR_MODS, 'Butter Garlic Naan,Mint Virgin Mojito'],
    ['Tandoor & Kebabs', 'Murgh Angara Tikka', 'ముర్గ్ అంగారా టిక్కా', 'Smoky boneless chicken skewers glazed with Kashmiri red masala.', 299, 112, 0, 1, 'spicy', 'tandoor', '/images/chicken-tikka-kebab.svg', 30, 2, 12, TANDOOR_MODS, 'Butter Garlic Naan'],
    ['Tandoor & Kebabs', 'Mutton Seekh Kebab', 'మటన్ సీఖ్ కబాబ్', 'Hand-minced spiced lamb seekh finished with fresh coriander & lime.', 349, 148, 0, 1, 'medium', 'tandoor', '/images/mutton-seekh-kebab.svg', 22, 3, 12, TANDOOR_MODS, 'Nizami Mutton Dum Biryani'],

    ['Curries & Breads', 'Old Delhi Butter Chicken', 'బటర్ చికెన్', 'Charred tikka simmered in silky makhani tomato-cashew butter gravy.', 339, 128, 0, 1, 'mild', 'kitchen', '/images/butter-chicken.svg', 25, 1, 13, CURRY_MODS, 'Butter Garlic Naan'],
    ['Curries & Breads', 'Butter Garlic Naan', 'బటర్ గార్లిక్ నాన్', 'Blistered clay-oven naan brushed with roasted garlic & cultured butter.', 65, 16, 1, 1, 'none', 'tandoor', '/images/garlic-naan.svg', 80, 2, 4, [], 'Old Delhi Butter Chicken'],

    ['Coolers & Shahi Desserts', 'Mint Virgin Mojito', 'మింట్ వర్జిన్ మొజిటో', 'Crushed fresh mint, lime wedges, chilled soda & light cane syrup.', 119, 26, 1, 1, 'none', 'bar', '/images/mint-mojito.svg', 50, 1, 3, [], 'Hyderabadi Chicken Dum Biryani'],
    ['Coolers & Shahi Desserts', 'Double Ka Meetha', 'డబుల్ కా మీఠా', 'Royal saffron bread pudding soaked in cardamom rabri & toasted nuts.', 129, 38, 1, 1, 'none', 'bar', '/images/double-ka-meetha.svg', 24, 2, 3, [], 'Nizami Mutton Dum Biryani'],
    ['Coolers & Shahi Desserts', 'Sweet Punjabi Lassi', 'స్వీట్ పంజాబీ లస్సీ', 'Thick earthen-pot yogurt lassi topped with saffron malai.', 99, 28, 1, 0, 'none', 'bar', '/images/sweet-lassi.svg', 30, 3, 3, [], 'Charcoal Tandoori Chicken'],
  ];

  const insertDish = db.prepare(
    `INSERT INTO menu_items
     (restaurant_id, category_id, name, name_hi, description, price, cost_price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order, prep_mins, modifiers_json, pairs_with)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  );
  const dishRows = [];
  for (const d of dishes) {
    const [cat, name, nameHi, desc, price, cost, isVeg, isPop, spice, station, img, stock, order, prep, mods, pairs] = d;
    const info = insertDish.run(rid, catIds[cat], name, nameHi, desc, price, cost, isVeg, isPop, spice, station, img, stock, order, prep, JSON.stringify(mods), pairs);
    dishRows.push({ id: Number(info.lastInsertRowid), name, price, station });
  }

  const insertPromo = db.prepare('INSERT OR IGNORE INTO promos (restaurant_id, code, label, type, value, min_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)');
  insertPromo.run(rid, 'DUM15', '15% off biryani orders above ₹599', 'percent', 15, 599);
  insertPromo.run(rid, 'FAMILY100', 'Flat ₹100 off bucket orders above ₹850', 'flat', 100, 850);

  if (!withHistory) return;

  seedOrdersAndReviews(db, rid, 'NZ', dishRows, [
    [['Hyderabadi Chicken Dum Biryani', 2], ['Charcoal Tandoori Chicken', 1], ['Mint Virgin Mojito', 2]],
    [['Nizami Mutton Dum Biryani', 1], ['Mutton Seekh Kebab', 1], ['Double Ka Meetha', 2]],
    [['Family Chicken Bucket Biryani', 1], ['Mint Virgin Mojito', 3]],
    [['Old Delhi Butter Chicken', 1], ['Butter Garlic Naan', 3], ['Sweet Punjabi Lassi', 2]],
    [['Murgh Angara Tikka', 1], ['Hyderabadi Chicken Dum Biryani', 2]],
    [['Subz Zafrani Dum Biryani', 2], ['Double Ka Meetha', 1]],
  ], [
    [2, [['Family Chicken Bucket Biryani', 1], ['Charcoal Tandoori Chicken', 1, 'Full (8 pcs)']], 'new', 'Farhan', '9820112233', 1, 'dine_in'],
    [4, [['Nizami Mutton Dum Biryani', 1, 'Double Masala Spicy'], ['Mint Virgin Mojito', 2]], 'cooking', 'Suhana', '', 0, 'takeaway'],
    [6, [['Murgh Angara Tikka', 1], ['Butter Garlic Naan', 2]], 'ready', 'Vikram', '9811223344', 1, 'delivery'],
  ], "Nizam's Royal Biryani", 'nizams-biryani', now);

  ensureOpsSeed(db, rid, 'nizams-biryani', now);
}

function seedOrdersAndReviews(db, rid, prefix, dishRows, sampleCombos, liveTickets, restName, slug, now) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const byName = Object.fromEntries(dishRows.map((d) => [d.name, d]));

  const insertOrder = db.prepare(
    `INSERT INTO orders
     (restaurant_id, order_code, invoice_no, table_number, guest_name, guest_phone, whatsapp_consent, status, payment_status, payment_method, subtotal, tax, total, notes, order_mode, session_closed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertOI = db.prepare(
    `INSERT INTO order_items (order_id, menu_item_id, name, price, quantity, station, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  let invSeq = 1;
  const mkOrder = (code, tbl, items, status, payStatus, payMethod, closed, ts, guest = '', phone = '', consent = 0, mode = 'dine_in') => {
    const subtotal = items.reduce((s, [n, q]) => s + (byName[n]?.price || 100) * q, 0);
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    const inv = `${prefix}/26-27/${String(invSeq++).padStart(4, '0')}`;
    const info = insertOrder.run(rid, code, inv, tbl, guest, phone, consent, status, payStatus, payMethod, subtotal, tax, total, '', mode, closed ? 1 : 0, ts, ts);
    const oid = Number(info.lastInsertRowid);
    for (const [n, q, itemNote = ''] of items) {
      const d = byName[n];
      if (!d) continue;
      insertOI.run(oid, d.id, d.name, d.price, q, d.station, itemNote);
    }
    return { oid, total };
  };

  const methods = ['upi', 'upi', 'cash', 'card'];
  const modes = ['dine_in', 'dine_in', 'dine_in', 'takeaway', 'delivery'];
  for (let dayOffset = 1; dayOffset <= 12; dayOffset++) {
    const baseDay = startOfToday.getTime() - dayOffset * 86400_000;
    const count = 4 + (dayOffset % 4);
    for (let k = 0; k < count; k++) {
      const hr = 11 + ((k * 2 + dayOffset) % 10);
      const ts = baseDay + hr * 3600_000 + ((k * 13) % 55) * 60_000;
      const combo = sampleCombos[(dayOffset + k) % sampleCombos.length];
      mkOrder(`${prefix}-H${dayOffset}${k}`, (k % 8) + 1, combo, 'served', 'paid', methods[(dayOffset + k) % methods.length], true, ts, '', '', 0, modes[(dayOffset + k) % modes.length]);
    }
  }

  const currentHr = new Date().getHours();
  for (let i = 0; i < 14; i++) {
    const hr = Math.max(9, Math.min(currentHr, 10 + (i % 10)));
    const ts = startOfToday.getTime() + hr * 3600_000 + ((i * 11) % 50) * 60_000;
    const safeTs = Math.min(ts, now - 25 * 60_000);
    const combo = sampleCombos[i % sampleCombos.length];
    mkOrder(`${prefix}-${101 + i}`, (i % 8) + 1, combo, 'served', 'paid', methods[i % methods.length], true, safeTs, '', '', 0, modes[i % modes.length]);
  }

  let liveIdx = 201;
  for (const [tbl, items, st, guest, phone, consent, mode] of liveTickets) {
    const offset = st === 'new' ? 60_000 : st === 'cooking' ? 6 * 60_000 : 11 * 60_000;
    mkOrder(`${prefix}-${liveIdx++}`, tbl, items, st, 'unpaid', '', false, now - offset, guest, phone, consent, mode);
    db.prepare('UPDATE tables SET status = ?, party_size = 3, opened_at = ? WHERE restaurant_id = ? AND number = ?').run('occupied', now - offset - 120_000, rid, tbl);
  }

  const insertReview = db.prepare(
    `INSERT INTO reviews (restaurant_id, table_number, rating, tags, comment, guest_name, guest_phone, whatsapp_consent, consent_timestamp, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertReview.run(rid, 2, 5, 'Tasty food,Fast service', `Ordering at ${restName} from the table QR was super fast — food arrived piping hot!`, 'Ananya S.', '9876012345', 1, now - 3 * 3600_000, now - 3 * 3600_000);
  insertReview.run(rid, 4, 5, 'Tasty food,Great vibe', 'Best modifiers & instant UPI bill split with friends. 10/10 experience!', 'Rohan K.', '9811098765', 1, now - 86400_000, now - 86400_000);
  insertReview.run(rid, 6, 4, 'Clean,Fast service', 'Smooth ordering and accurate kitchen timing. Will visit again.', 'Meera P.', '', 0, null, now - 2 * 86400_000);

  const insertWA = db.prepare(
    `INSERT INTO whatsapp_logs (restaurant_id, recipient_type, to_phone, message_type, body_text, status, mode, consent_verified, provider_response, created_at)
     VALUES (?, ?, ?, ?, ?, 'logged_demo', 'demo', ?, ?, ?)`
  );
  insertWA.run(rid, 'owner', '919876543210', 'new_order', `New order at ${restName}!\nKitchen & TV Display updated live.`, 0, '{"note":"Demo log"}', now - 60_000);
  insertWA.run(rid, 'guest', '919876012345', 'review_request', `Thank you for dining at ${restName}! Rate your visit: /r/${slug}/table/2#review`, 1, '{"note":"Consent verified"}', now - 3 * 3600_000);

  const insertCare = db.prepare('INSERT INTO care_logs (restaurant_id, log_date, category, summary, created_at) VALUES (?, ?, ?, ?, ?)');
  const todayStr = new Date().toISOString().slice(0, 10);
  insertCare.run(rid, todayStr, 'backup', 'Verified nightly SQLite backup & test restore on staging copy.', now - 86400_000);
  insertCare.run(rid, todayStr, 'menu', `Updated seasonal modifiers & food cost margins for ${restName}.`, now - 3 * 86400_000);
}

export function resetRestaurantDemoData(db, rid) {
  const rest = db.prepare('SELECT slug FROM restaurants WHERE id = ?').get(rid);
  db.exec('BEGIN;');
  try {
    db.prepare('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE restaurant_id = ?)').run(rid);
    db.prepare('DELETE FROM orders WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM service_alerts WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM reviews WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM whatsapp_logs WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM care_logs WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM promos WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM day_closes WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM raw_materials WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM expenses WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM reservations WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM waitlist WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM loyalty_wallets WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM staff_shifts WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM campaigns WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM menu_items WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM categories WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM tables WHERE restaurant_id = ?').run(rid);
    if (rest?.slug === 'ember-and-bun') seedEmberAndBunContent(db, rid, Date.now(), true);
    else if (rest?.slug === 'nizams-biryani') seedNizamsBiryaniContent(db, rid, Date.now(), true);
    else seedRestaurantContent(db, rid, Date.now(), true);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
