import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  seedIfEmpty(db);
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
      status TEXT DEFAULT 'free', -- free | occupied | bill_requested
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
      spice_level TEXT DEFAULT 'mild', -- mild | medium | spicy | none
      station TEXT DEFAULT 'kitchen',  -- kitchen | bar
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
      status TEXT NOT NULL DEFAULT 'new', -- new | cooking | ready | served | cancelled
      payment_status TEXT NOT NULL DEFAULT 'unpaid', -- unpaid | pending_verification | paid
      payment_method TEXT DEFAULT '', -- cash | card | upi | online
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
      alert_type TEXT NOT NULL, -- waiter | bill
      reason TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open', -- open | acknowledged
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
      category TEXT DEFAULT 'fix', -- fix | backup | menu | update
      summary TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_rest_created ON orders(restaurant_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_rest_table ON orders(restaurant_id, table_number, session_closed);
    CREATE INDEX IF NOT EXISTS idx_alerts_rest_status ON service_alerts(restaurant_id, status);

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
  `);

  // Idempotent upgrades for existing databases
  ensureColumn(db, 'tables', 'party_size', 'INTEGER DEFAULT 0');
  ensureColumn(db, 'tables', 'opened_at', 'INTEGER');
  ensureColumn(db, 'menu_items', 'prep_mins', 'INTEGER DEFAULT 10');
  ensureColumn(db, 'menu_items', 'modifiers_json', "TEXT DEFAULT '[]'");
  ensureColumn(db, 'menu_items', 'pairs_with', "TEXT DEFAULT ''");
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
}

function seedIfEmpty(db) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM restaurants').get().c;
  if (count > 0) return;
  const now = Date.now();

  const restInfo = db
    .prepare(
      `INSERT INTO restaurants
       (slug, name, tagline, brand_color, currency, address, phone, gstin, upi_id, upi_name, wa_owner_phone, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'kesari-cafe',
      'Kesari Cafe',
      'Fresh kulhad chai, smoky rolls & homestyle Indian comfort food',
      '#F26B1D',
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

  // Demo users — respects OWNER_INITIAL_PASSWORD env var for zero-default production boots!
  const envOwnerPw = process.env.OWNER_INITIAL_PASSWORD && process.env.OWNER_INITIAL_PASSWORD.length >= 8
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

export function seedRestaurantContent(db, rid, now = Date.now(), withHistory = false) {
  // 8 Tables across 3 zones (matches Step 3 p.11)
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
  for (const [num, label, zone, seats] of zones) {
    insertTable.run(rid, num, label, zone, seats, 'free');
  }

  // 4 Categories
  const catDefs = [
    ['Chai & Drinks', 'चाय और पेय', 1],
    ['Starters & Rolls', 'स्टार्टर और रोल', 2],
    ['Mains & Thalis', 'मुख्य भोजन और थाली', 3],
    ['Desserts', 'मिठाइयाँ', 4],
  ];
  const insertCat = db.prepare(
    'INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)'
  );
  const catIds = {};
  for (const [name, nameHi, order] of catDefs) {
    const info = insertCat.run(rid, name, nameHi, order);
    catIds[name] = Number(info.lastInsertRowid);
  }

  // 15 Authentic Indian cafe dishes with real customizations, prep times & smart upsells!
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
    ['Chai & Drinks', 'Masala chai', 'मसाला चाय', 'Fresh ginger, cardamom & Assam tea simmered in a clay kulhad.', 40, 1, 1, 'none', 'bar', '/images/masala-chai.jpg', 120, 1, 4, MODS.chai, 'Samosa chaat,Paneer tikka roll'],
    ['Chai & Drinks', 'Sweet lassi', 'मीठी लस्सी', 'Creamy churned Punjabi yogurt topped with pistachios & saffron.', 90, 1, 1, 'none', 'bar', '/images/sweet-lassi.svg', 35, 2, 4, MODS.cold, 'Veg thali,Paneer tikka roll'],
    ['Chai & Drinks', 'Cold coffee', 'कोल्ड कॉफ़ी', 'Thick whipped cafe-style cold coffee with light cocoa drizzle.', 130, 1, 0, 'none', 'bar', '/images/cold-coffee.svg', 40, 3, 5, MODS.cold, 'Crispy masala fries,Samosa chaat'],
    ['Chai & Drinks', 'Nimbu soda', 'नींबू सोडा', 'Chilled fresh lime cooler with black salt & roasted cumin.', 60, 1, 0, 'none', 'bar', '/images/sweet-lassi.svg', 50, 4, 3, MODS.cold, 'Crispy masala fries'],

    ['Starters & Rolls', 'Paneer tikka roll', 'पनीर टिक्का रोल', 'Smoky charred paneer wrapped in flaky paratha with mint chutney.', 180, 1, 1, 'medium', 'kitchen', '/images/paneer-tikka-roll.jpg', 28, 1, 10, MODS.roll, 'Masala chai,Sweet lassi'],
    ['Starters & Rolls', 'Tomato shorba', 'टमाटर शोरबा', 'Slow-roasted tomato broth finished with cream & crisp croutons.', 120, 1, 0, 'mild', 'kitchen', '/images/tomato-shorba.svg', 24, 2, 7, [], 'Veg thali,Paneer tikka roll'],
    ['Starters & Rolls', 'Samosa chaat', 'समोसा चाट', 'Crushed crisp samosa layered with dahi, tamarind, mint & sev.', 110, 1, 1, 'medium', 'kitchen', '/images/samosa-chaat.svg', 30, 3, 6, MODS.chaat, 'Masala chai,Sweet lassi'],
    ['Starters & Rolls', 'Crispy masala fries', 'मसाला फ्राइज़', 'Golden skin-on fries tossed in tangy house spice blend.', 115, 1, 0, 'spicy', 'kitchen', '/images/crispy-fries.svg', 45, 4, 8, MODS.chaat, 'Cold coffee,Nimbu soda'],

    ['Mains & Thalis', 'Veg thali', 'वेज थाली', 'Dal makhani, paneer masala, jeera rice, garlic naan, raita & pickle.', 260, 1, 1, 'medium', 'kitchen', '/images/veg-thali.jpg', 22, 1, 14, MODS.thali, 'Sweet lassi,Malai kulfi'],
    ['Mains & Thalis', 'Dal tadka combo', 'दाल तड़का कॉम्बो', 'Yellow dal tempered with garlic ghee, served with jeera rice.', 190, 1, 0, 'mild', 'kitchen', '/images/veg-thali.jpg', 26, 4, 12, MODS.thali, 'Masala chai,Gulab jamun'],
    ['Mains & Thalis', 'Veg dum biryani', 'वेज दम बिरयानी', 'Fragrant saffron basmati layered with spiced veggies & mint raita.', 240, 1, 1, 'medium', 'kitchen', '/images/veg-biryani.svg', 18, 2, 15, MODS.biryani, 'Sweet lassi,Gulab jamun'],
    ['Mains & Thalis', 'Butter chicken & naan', 'बटर चिकन और नान', 'Velvety tomato-cashew gravy with smoky chicken & butter naan.', 320, 0, 1, 'mild', 'kitchen', '/images/butter-chicken.svg', 15, 3, 16, MODS.thali, 'Sweet lassi,Gulab jamun'],

    ['Desserts', 'Malai kulfi', 'मलाई कुल्फी', 'Dense traditional kulfi with saffron, almond & green cardamom.', 95, 1, 1, 'none', 'bar', '/images/malai-kulfi.svg', 20, 1, 2, [], 'Masala chai'],
    ['Desserts', 'Gulab jamun', 'गुलाब जामुन', 'Warm khoya dumplings soaked in rose-cardamom sugar syrup.', 85, 1, 1, 'none', 'bar', '/images/gulab-jamun.svg', 32, 2, 3, MODS.dessert, 'Masala chai'],
    ['Desserts', 'Kesari phirni', 'केसरी फिरनी', 'Slow-cooked saffron rice pudding chilled in earthen bowls.', 105, 1, 0, 'none', 'bar', '/images/malai-kulfi.svg', 4, 3, 2, [], 'Masala chai'],
  ];

  const insertDish = db.prepare(
    `INSERT INTO menu_items
     (restaurant_id, category_id, name, name_hi, description, price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order, prep_mins, modifiers_json, pairs_with)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  );
  const dishRows = [];
  for (const d of dishes) {
    const [cat, name, nameHi, desc, price, isVeg, isPop, spice, station, img, stock, order, prep, mods, pairs] = d;
    const info = insertDish.run(rid, catIds[cat], name, nameHi, desc, price, isVeg, isPop, spice, station, img, stock, order, prep, JSON.stringify(mods), pairs);
    dishRows.push({ id: Number(info.lastInsertRowid), name, price, station });
  }

  // Seed sample dine-in promos (NEVER tied to review stars!)
  const insertPromo = db.prepare(
    'INSERT OR IGNORE INTO promos (restaurant_id, code, label, type, value, min_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
  );
  insertPromo.run(rid, 'WELCOME10', '10% off orders above ₹250', 'percent', 10, 250);
  insertPromo.run(rid, 'CHAI20', 'Flat ₹20 off chai & snacks above ₹150', 'flat', 20, 150);

  if (!withHistory) return;

  // Seed realistic today + monthly orders so Dashboard, KDS & One-Page Report shine immediately!
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const byName = Object.fromEntries(dishRows.map((d) => [d.name, d]));

  const insertOrder = db.prepare(
    `INSERT INTO orders
     (restaurant_id, order_code, table_number, guest_name, guest_phone, whatsapp_consent, status, payment_status, payment_method, subtotal, tax, total, notes, session_closed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertOI = db.prepare(
    `INSERT INTO order_items (order_id, menu_item_id, name, price, quantity, station, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const mkOrder = (code, tbl, items, status, payStatus, payMethod, closed, ts, guest = '', phone = '', consent = 0, note = '') => {
    const subtotal = items.reduce((s, [n, q]) => s + byName[n].price * q, 0);
    const tax = Math.round(subtotal * 0.05);
    const total = subtotal + tax;
    const info = insertOrder.run(rid, code, tbl, guest, phone, consent, status, payStatus, payMethod, subtotal, tax, total, note, closed ? 1 : 0, ts, ts);
    const oid = Number(info.lastInsertRowid);
    for (const [n, q, itemNote = ''] of items) {
      const d = byName[n];
      insertOI.run(oid, d.id, d.name, d.price, q, d.station, itemNote);
    }
    return { oid, total };
  };

  // Historical closed orders over past 12 days (for Monthly One-Page Report)
  const sampleCombos = [
    [['Masala chai', 2], ['Paneer tikka roll', 1]],
    [['Veg thali', 2], ['Sweet lassi', 2]],
    [['Veg dum biryani', 1], ['Cold coffee', 2], ['Gulab jamun', 1]],
    [['Butter chicken & naan', 1], ['Masala chai', 2]],
    [['Samosa chaat', 2], ['Masala chai', 3]],
    [['Tomato shorba', 2], ['Veg thali', 1], ['Malai kulfi', 2]],
    [['Crispy masala fries', 1], ['Cold coffee', 2]],
    [['Paneer tikka roll', 2], ['Sweet lassi', 2], ['Malai kulfi', 1]],
  ];
  const methods = ['upi', 'upi', 'cash', 'card'];
  for (let dayOffset = 1; dayOffset <= 12; dayOffset++) {
    const baseDay = startOfToday.getTime() - dayOffset * 86400_000;
    const count = 4 + (dayOffset % 4);
    for (let k = 0; k < count; k++) {
      const hr = 11 + ((k * 2 + dayOffset) % 10);
      const ts = baseDay + hr * 3600_000 + (k * 13 % 55) * 60_000;
      const combo = sampleCombos[(dayOffset + k) % sampleCombos.length];
      mkOrder(`KC-H${dayOffset}${k}`, (k % 8) + 1, combo, 'served', 'paid', methods[(dayOffset + k) % methods.length], true, ts);
    }
  }

  // Earlier today closed orders (so today's bar chart & KPIs look lively!)
  const currentHr = new Date().getHours();
  for (let i = 0; i < 14; i++) {
    const hr = Math.max(9, Math.min(currentHr, 10 + (i % 10)));
    const ts = startOfToday.getTime() + hr * 3600_000 + (i * 11 % 50) * 60_000;
    const safeTs = Math.min(ts, now - 25 * 60_000);
    const combo = sampleCombos[i % sampleCombos.length];
    mkOrder(`KC-${101 + i}`, (i % 8) + 1, combo, 'served', 'paid', methods[i % methods.length], true, safeTs);
  }

  // 3 LIVE active kitchen tickets (matching Step 3 p.11 screenshot!)
  mkOrder('KC-201', 7, [['Masala chai', 2], ['Paneer tikka roll', 1, 'Extra mint chutney']], 'new', 'unpaid', '', false, now - 60_000, 'Priya', '9820112233', 1);
  mkOrder('KC-202', 3, [['Veg thali', 1], ['Sweet lassi', 2]], 'cooking', 'unpaid', '', false, now - 6 * 60_000, 'Aarav', '', 0);
  mkOrder('KC-203', 5, [['Malai kulfi', 2]], 'ready', 'unpaid', '', false, now - 11 * 60_000, 'Neha', '9811223344', 1);

  db.prepare('UPDATE tables SET status = ?, party_size = 3, opened_at = ? WHERE restaurant_id = ? AND number = 7').run('occupied', now - 4 * 60_000, rid);
  db.prepare('UPDATE tables SET status = ?, party_size = 2, opened_at = ? WHERE restaurant_id = ? AND number = 3').run('occupied', now - 16 * 60_000, rid);
  db.prepare('UPDATE tables SET status = ?, party_size = 2, opened_at = ? WHERE restaurant_id = ? AND number = 5').run('occupied', now - 22 * 60_000, rid);

  // Sample reviews (with honest consent flags)
  const insertReview = db.prepare(
    `INSERT INTO reviews (restaurant_id, table_number, rating, tags, comment, guest_name, guest_phone, whatsapp_consent, consent_timestamp, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertReview.run(rid, 2, 5, 'Tasty food,Fast service', 'Loved scanning the QR — masala chai arrived hot in 4 minutes!', 'Ananya S.', '9876012345', 1, now - 3 * 3600_000, now - 3 * 3600_000);
  insertReview.run(rid, 4, 5, 'Tasty food,Great vibe', 'Paneer tikka roll and sweet lassi are unbeatable. Easy UPI checkout.', 'Rohan K.', '9811098765', 1, now - 86400_000, now - 86400_000);
  insertReview.run(rid, 6, 4, 'Clean,Fast service', 'Smooth ordering from table, would love one more Jain option.', 'Meera P.', '', 0, null, now - 2 * 86400_000);

  // Sample WhatsApp logs (matching p.13!)
  const insertWA = db.prepare(
    `INSERT INTO whatsapp_logs (restaurant_id, recipient_type, to_phone, message_type, body_text, status, mode, consent_verified, provider_response, created_at)
     VALUES (?, ?, ?, ?, ?, 'logged_demo', 'demo', ?, ?, ?)`
  );
  insertWA.run(rid, 'owner', '919876543210', 'new_order', 'New order, Table 7\n2 Masala chai, 1 Paneer tikka roll\nTotal ₹273', 0, '{"note":"Demo log"}', now - 60_000);
  insertWA.run(rid, 'owner', '919876543210', 'daily_summary', 'Today at Kesari Cafe\n17 orders, ₹6,420 in sales\nTop dish: Paneer tikka roll', 0, '{"note":"Demo log"}', now - 86400_000);
  insertWA.run(rid, 'guest', '919876012345', 'review_request', 'Thank you for eating with us today at Kesari Cafe. How was it?\nRate your visit: /r/kesari-cafe/table/2#review', 1, '{"note":"Consent verified"}', now - 3 * 3600_000);

  // Sample Monthly Care Log (for Step 10 One-Page Report)
  const insertCare = db.prepare(
    'INSERT INTO care_logs (restaurant_id, log_date, category, summary, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  const todayStr = new Date().toISOString().slice(0, 10);
  insertCare.run(rid, todayStr, 'backup', 'Verified nightly SQLite backup & test restore on staging copy.', now - 86400_000);
  insertCare.run(rid, todayStr, 'menu', 'Added Kesari phirni seasonal dessert and updated masala chai photo.', now - 3 * 86400_000);
  insertCare.run(rid, todayStr, 'fix', 'Adjusted kitchen station chime volume for evening rush.', now - 6 * 86400_000);
}

export function resetRestaurantDemoData(db, rid) {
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
    db.prepare('DELETE FROM menu_items WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM categories WHERE restaurant_id = ?').run(rid);
    db.prepare('DELETE FROM tables WHERE restaurant_id = ?').run(rid);
    seedRestaurantContent(db, rid, Date.now(), true);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
