import { hashPassword } from './auth.js';

// Exact Stack Burg menu sourced directly from https://stackburg.com/menu (all 24 pages)
// with real food photos downloaded from https://stackburg.com/assets/menu/img/*.webp
const BURGER_ADDONS = JSON.stringify([
  {
    group: 'Extra Patty',
    type: 'single',
    required: false,
    options: [
      { label: 'Extra Veg Patty', price: 40 },
      { label: 'Extra Chicken Patty', price: 100 },
      { label: 'Extra Mutton Patty', price: 180 },
    ],
  },
  {
    group: 'Add-ons',
    type: 'multi',
    required: false,
    options: [
      { label: 'Extra Cheese Slice', price: 45 },
      { label: 'French Fries', price: 80 },
    ],
  },
]);

const SANDWICH_ADDONS = JSON.stringify([
  {
    group: 'Add-ons',
    type: 'multi',
    required: false,
    options: [{ label: 'Extra Cheese', price: 45 }],
  },
]);

const MOMO_FLAVOURS = ['Classic', 'Schezwan', 'Honey Chilli', 'Cheesy Creamy', 'Lemon Pepper', 'Dynamite'];
const MOMO_PRICES = {
  Veg: { isVeg: 1, prices: [109, 119, 129, 119, 139, 139] },
  Chicken: { isVeg: 0, prices: [119, 129, 139, 129, 149, 149] },
  Paneer: { isVeg: 1, prices: [129, 139, 149, 139, 159, 159] },
};

const GOLDEN_MOMO_ITEMS = [];
for (const [filling, cfg] of Object.entries(MOMO_PRICES)) {
  MOMO_FLAVOURS.forEach((flavour, i) => {
    GOLDEN_MOMO_ITEMS.push({
      name: `${filling} ${flavour} Golden Momos`,
      desc: `Golden, crispy ${filling.toLowerCase()} momos tossed in ${flavour.toLowerCase()} sauce.`,
      price: cfg.prices[i],
      is_veg: cfg.isVeg,
      spice: i >= 4 ? 'hot' : i === 1 || i === 2 ? 'medium' : 'mild',
      station: 'kitchen',
      popular: i === 5 || i === 0 ? 1 : 0,
      image: '/images/stackburg/momos.webp',
    });
  });
}

export const STACK_BURG_MENU = [
  {
    name: 'Starters & Golden Momos',
    name_hi: 'స్టార్టర్లు & మోమోస్',
    items: [
      { name: 'The Momo Selection (6 pcs)', desc: 'A signature platter of 6 Golden Momos — one of each flavour: Classic, Schezwan, Honey Chilli, Cheesy Creamy, Lemon Pepper & Dynamite.', price: 169, is_veg: 1, spice: 'medium', station: 'kitchen', popular: 1, image: '/images/stackburg/momo-sel.webp' },
      ...GOLDEN_MOMO_ITEMS,
    ],
  },
  {
    name: 'Crispy Bites',
    name_hi: 'క్రిస్పీ బైట్స్',
    items: [
      { name: 'Mozzarella Melt Sticks (5 pcs)', desc: 'Crispy golden sticks with a molten mozzarella centre.', price: 189, is_veg: 1, spice: 'mild', station: 'kitchen', popular: 1, image: '/images/stackburg/mozz.webp' },
      { name: 'Nashville Hot Strips (5 pcs)', desc: 'Crispy chicken strips with a bold Nashville spice kick.', price: 219, is_veg: 0, spice: 'hot', station: 'kitchen', popular: 1, image: '/images/stackburg/nash-strips.webp' },
      { name: 'Honey Glazed Tenders (5 pcs)', desc: 'Crispy chicken tenders tossed in a rich, sweet and smoky glaze.', price: 189, is_veg: 0, spice: 'mild', station: 'kitchen', popular: 0, image: '/images/stackburg/honey-tenders.webp' },
      { name: 'Kandhari Pops — Chicken', desc: 'Crispy chicken pops tossed in our signature Kandhari sauce.', price: 129, is_veg: 0, spice: 'medium', station: 'kitchen', popular: 0, image: '/images/stackburg/pops-kandhari.webp' },
      { name: 'Kandhari Pops — Paneer', desc: 'Crispy paneer pops tossed in our signature Kandhari sauce.', price: 139, is_veg: 1, spice: 'medium', station: 'kitchen', popular: 0, image: '/images/stackburg/pops-kandhari.webp' },
      { name: 'Dynamite Pops — Chicken', desc: 'Crispy chicken pops coated in a creamy, spicy dynamite sauce.', price: 129, is_veg: 0, spice: 'hot', station: 'kitchen', popular: 1, image: '/images/stackburg/pops-dynamite.webp' },
      { name: 'Dynamite Pops — Paneer', desc: 'Crispy paneer pops coated in a creamy, spicy dynamite sauce.', price: 139, is_veg: 1, spice: 'hot', station: 'kitchen', popular: 0, image: '/images/stackburg/pops-dynamite.webp' },
    ],
  },
  {
    name: 'Loaded Fries',
    name_hi: 'లోడెడ్ ఫ్రైస్',
    items: [
      { name: 'The O.G. Chick N Crisp', desc: 'Crispy chicken, golden fries and our signature chipotle-malai sauce, finished with jalapeños and spring onion.', price: 169, is_veg: 0, spice: 'medium', station: 'kitchen', popular: 1, image: '/images/stackburg/og-fries.webp' },
      { name: 'Honey Chilli Crunch', desc: 'Crispy chicken and golden fries tossed in a sweet honey-chilli glaze, layered with our signature sauce.', price: 169, is_veg: 0, spice: 'medium', station: 'kitchen', popular: 0, image: '/images/stackburg/og-fries.webp' },
      { name: 'Chilli Paneer Overloaded', desc: 'Golden fries piled with paneer, creamy and chipotle sauces, a lively chilli kick and fresh garnish.', price: 179, is_veg: 1, spice: 'medium', station: 'kitchen', popular: 0, image: '/images/stackburg/og-fries.webp' },
      { name: 'Stack Melt', desc: 'Golden fries layered with a rich cheddar-mozzarella melt, signature sauces and a flavourful finish.', price: 199, is_veg: 1, spice: 'mild', station: 'kitchen', popular: 0, image: '/images/stackburg/og-fries.webp' },
      { name: 'The Cheese & Chicken Melt', desc: 'Golden fries loaded with crispy chicken, a generous cheddar and mozzarella melt, signature sauces and a bold, savoury finish.', price: 249, is_veg: 0, spice: 'mild', station: 'kitchen', popular: 1, image: '/images/stackburg/og-fries.webp' },
    ],
  },
  {
    name: 'Mac & Pasta',
    name_hi: 'మ్యాక్ & పాస్తా',
    items: [
      { name: 'The Classic Mac', desc: 'Creamy macaroni with a rich cheese sauce, mozzarella, paneer, broccoli and sweet corn.', price: 179, is_veg: 1, spice: 'mild', station: 'kitchen', popular: 0, image: '/images/stackburg/mac.webp' },
      { name: 'Nashville Mac', desc: 'Creamy, cheesy macaroni topped with Nashville-style chicken strips, a hint of chipotle and a bold, spicy finish.', price: 219, is_veg: 0, spice: 'hot', station: 'kitchen', popular: 1, image: '/images/stackburg/mac.webp' },
      { name: 'Chicken Alfredo', desc: 'Penne tossed in a smooth, creamy Alfredo sauce with sautéed chicken, mozzarella and a delicate herb finish.', price: 269, is_veg: 0, spice: 'mild', station: 'kitchen', popular: 1, image: '/images/stackburg/pasta.webp' },
      { name: 'Creamy Herb Alfredo', desc: 'Penne in a velvety Alfredo sauce with herbs, vegetables and a touch of mozzarella.', price: 219, is_veg: 1, spice: 'mild', station: 'kitchen', popular: 0, image: '/images/stackburg/pasta.webp' },
      { name: 'Chicken Arrabbiata', desc: 'Penne tossed in a bold, spicy red sauce with sautéed chicken, mozzarella and a lively chilli finish.', price: 279, is_veg: 0, spice: 'hot', station: 'kitchen', popular: 0, image: '/images/stackburg/pasta.webp' },
      { name: 'Penne Arrabbiata', desc: 'Penne coated in a rich, spicy tomato-red sauce, finished with herbs, mozzarella and a satisfying kick.', price: 229, is_veg: 1, spice: 'hot', station: 'kitchen', popular: 0, image: '/images/stackburg/pasta.webp' },
    ],
  },
  {
    name: 'Pizzas',
    name_hi: 'పిజ్జాలు',
    items: [
      { name: 'The Chick Fix (9")', desc: 'Chicken, mozzarella, onion, tomato, capsicum and black olives.', price: 349, is_veg: 0, spice: 'mild', station: 'pizza', popular: 1, image: '/images/stackburg/chick-fix.webp' },
      { name: 'Crunchy Chick (9")', desc: 'Crispy chicken strips, melted mozzarella, onion, tomato, yellow capsicum and black olives.', price: 369, is_veg: 0, spice: 'mild', station: 'pizza', popular: 1, image: '/images/stackburg/crunchy-chick.webp' },
      { name: 'Veggie Riot (9")', desc: 'A loaded mix of paneer, mushroom, sweet corn, capsicum, jalapeño and mozzarella.', price: 349, is_veg: 1, spice: 'medium', station: 'pizza', popular: 0, image: '/images/stackburg/veggie-riot.webp' },
      { name: 'Classic Margherita (9")', desc: 'A timeless combination of pizza sauce and melted mozzarella.', price: 299, is_veg: 1, spice: 'mild', station: 'pizza', popular: 0, image: '/images/stackburg/margherita.webp' },
      { name: 'Chicken Pocket Pizza', desc: 'A cheesy pizza pocket filled with chicken, onion, tomato, capsicum and black olives.', price: 189, is_veg: 0, spice: 'mild', station: 'pizza', popular: 0, image: '/images/stackburg/pocket.webp' },
      { name: 'Veggie Pocket Pizza', desc: 'A cheesy pocket packed with mushroom, sweet corn, onion, tomato and capsicum.', price: 189, is_veg: 1, spice: 'mild', station: 'pizza', popular: 0, image: '/images/stackburg/pocket.webp' },
      { name: 'Paneer Pocket Pizza', desc: 'Paneer, mozzarella, onion, tomato, yellow capsicum and black olives in a pizza pocket.', price: 199, is_veg: 1, spice: 'mild', station: 'pizza', popular: 0, image: '/images/stackburg/pocket.webp' },
    ],
  },
  {
    name: 'Wraps & Sandwiches',
    name_hi: 'ర్యాప్స్ & శాండ్‌విచ్‌లు',
    items: [
      { name: 'The K-Flip Wrap', desc: 'Crispy Korean-style chicken, spicy mayo, cheese and fresh crunch. Made fresh (20–30 min).', price: 219, is_veg: 0, spice: 'medium', station: 'kitchen', popular: 1, image: '/images/stackburg/wrap-k.webp' },
      { name: 'Paneer Punch Wrap', desc: 'Crispy paneer, spicy mayo, cheese and fresh vegetables. Made fresh (20–30 min).', price: 199, is_veg: 1, spice: 'medium', station: 'kitchen', popular: 0, image: '/images/stackburg/wrap-paneer.webp' },
      { name: 'Fire Fold Wrap', desc: 'Juicy chicken, chipotle sauce, spicy mayo and cheese, wrapped with fresh crunch. Made fresh (20–30 min).', price: 209, is_veg: 0, spice: 'hot', station: 'kitchen', popular: 1, image: '/images/stackburg/wrap-fire.webp' },
      { name: 'Stack Club Sandwich', desc: 'A hearty, triple-layered chicken club with cheese, fresh veggies and our signature sauce.', price: 269, is_veg: 0, spice: 'mild', station: 'kitchen', popular: 1, image: '/images/stackburg/sandwich.webp', modifiers_json: SANDWICH_ADDONS },
      { name: 'Classic Chickwich', desc: 'Classic grilled chicken sandwich with cheese, fresh vegetables and our signature sauce.', price: 169, is_veg: 0, spice: 'mild', station: 'kitchen', popular: 0, image: '/images/stackburg/sandwich.webp', modifiers_json: SANDWICH_ADDONS },
      { name: 'Bang Bang Paneer Sandwich', desc: 'Crispy paneer, lettuce and fresh crunch, loaded with our signature bang bang sauce.', price: 269, is_veg: 1, spice: 'medium', station: 'kitchen', popular: 0, image: '/images/stackburg/sandwich.webp', modifiers_json: SANDWICH_ADDONS },
      { name: 'Veg Classic Sandwich', desc: 'A fresh and flavourful sandwich with crisp veggies, cheese and our signature sauce.', price: 149, is_veg: 1, spice: 'mild', station: 'kitchen', popular: 0, image: '/images/stackburg/sandwich.webp', modifiers_json: SANDWICH_ADDONS },
    ],
  },
  {
    name: 'Burgers',
    name_hi: 'బర్గర్లు',
    items: [
      { name: 'The O.G. Stack', desc: 'Stack Burg Signature — a classic chicken patty, a crispy chicken fillet, caramelised onions and double cheese.', price: 349, is_veg: 0, spice: 'mild', station: 'grill', popular: 1, image: '/images/stackburg/og-stack.webp', modifiers_json: BURGER_ADDONS },
      { name: 'Zingster', desc: 'Our crispy chicken burger with a crunchy bite and bold flavour.', price: 249, is_veg: 0, spice: 'medium', station: 'grill', popular: 1, image: '/images/stackburg/zingster.webp', modifiers_json: BURGER_ADDONS },
      { name: 'Fire Stack', desc: 'Nashville-style fried chicken with a spicy kick that brings the heat.', price: 259, is_veg: 0, spice: 'hot', station: 'grill', popular: 1, image: '/images/stackburg/fire-stack.webp', modifiers_json: BURGER_ADDONS },
      { name: 'Chicken Classic', desc: 'A juicy chicken patty with cheese, jalapeños and our signature sauces.', price: 249, is_veg: 0, spice: 'medium', station: 'grill', popular: 0, image: '/images/stackburg/chicken-classic.webp', modifiers_json: BURGER_ADDONS },
      { name: 'The Green Stack', desc: 'A hearty veg patty with cheese, fresh greens and our signature sauces.', price: 169, is_veg: 1, spice: 'mild', station: 'grill', popular: 0, image: '/images/stackburg/green-stack.webp', modifiers_json: BURGER_ADDONS },
      { name: 'The Mutton Smash', desc: 'A juicy mutton patty, topped with caramelised onions, cheese and BBQ sauce.', price: 349, is_veg: 0, spice: 'mild', station: 'grill', popular: 1, image: '/images/stackburg/mutton.webp', modifiers_json: BURGER_ADDONS },
    ],
  },
  {
    name: 'Beverages',
    name_hi: 'పానీయాలు',
    items: [
      { name: 'Blue Zingora', desc: 'Vibrant, fruity mocktail blend.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/mocktails.webp' },
      { name: 'Apple Storm', desc: 'Crisp, refreshing apple mocktail blend.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/mocktails.webp' },
      { name: 'Scarlet Wave', desc: 'Bold berry-inspired mocktail blend.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/mocktails.webp' },
      { name: 'Classic Iced Tea', desc: 'Chilled classic brewed iced tea.', price: 109, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/icedtea.webp' },
      { name: 'Peach Iced Tea', desc: 'Refreshing chilled peach iced tea.', price: 119, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/icedtea.webp' },
      { name: 'Pomegranate Iced Tea', desc: 'Chilled iced tea with bright pomegranate.', price: 119, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/icedtea.webp' },
      { name: 'Lemon & Mint Mojito', desc: 'Classic fizzy lemon and fresh mint mojito.', price: 149, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/mojito.webp' },
      { name: 'Blue Lagoon Mojito', desc: 'Vibrant citrus blue lagoon mojito.', price: 149, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/mojito.webp' },
      { name: 'Green Apple Mojito', desc: 'Tangy green apple sparkling mojito.', price: 149, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/mojito.webp' },
      { name: 'Strawberry Mojito', desc: 'Sweet strawberry and mint sparkling mojito.', price: 149, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/mojito.webp' },
      { name: 'Taro Boba', desc: 'Creamy taro bubble tea with chewy boba pearls.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/bubble.webp' },
      { name: 'Thai Boba', desc: 'Rich Thai milk bubble tea with chewy boba pearls.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/bubble.webp' },
      { name: 'Matcha Boba', desc: 'Smooth matcha bubble tea with chewy boba pearls.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/bubble.webp' },
      { name: 'Coffee Boba', desc: 'Iced coffee bubble tea with chewy boba pearls.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/bubble.webp' },
    ],
  },
  {
    name: 'Coffee & Desserts',
    name_hi: 'కాఫీ & డెజర్ట్‌లు',
    items: [
      { name: 'Americano', desc: 'Smooth espresso topped with hot water.', price: 99, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/coffee.webp' },
      { name: 'Espresso', desc: 'Bold single-shot coffee extraction.', price: 119, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/coffee.webp' },
      { name: 'Cappuccino', desc: 'Rich espresso with steamed milk and thick foam.', price: 149, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/coffee.webp' },
      { name: 'Flat White', desc: 'Velvety microfoam over double espresso.', price: 169, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/coffee.webp' },
      { name: 'Latte', desc: 'Smooth espresso with steamed creamy milk.', price: 169, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/coffee.webp' },
      { name: 'Gudbud Sundae', desc: 'Classic layered ice cream sundae.', price: 150, is_veg: 1, spice: 'mild', station: 'dessert', popular: 0, image: '/images/stackburg/sundae.webp' },
      { name: 'Cold Duck Sundae', desc: 'Signature chilled ice cream sundae.', price: 160, is_veg: 1, spice: 'mild', station: 'dessert', popular: 0, image: '/images/stackburg/sundae.webp' },
      { name: 'Dil Kush Sundae', desc: 'Rich, indulgent signature sundae.', price: 160, is_veg: 1, spice: 'mild', station: 'dessert', popular: 0, image: '/images/stackburg/sundae.webp' },
      { name: 'Nut Cascade Sundae', desc: 'Ice cream sundae loaded with roasted nuts.', price: 210, is_veg: 1, spice: 'mild', station: 'dessert', popular: 1, image: '/images/stackburg/sundae.webp' },
      { name: 'Chocolate Twinkle Sundae', desc: 'Decadent chocolate ice cream sundae.', price: 190, is_veg: 1, spice: 'mild', station: 'dessert', popular: 0, image: '/images/stackburg/sundae.webp' },
      { name: 'Teenage Love Sundae', desc: 'Crowd-favourite sweet layered sundae.', price: 180, is_veg: 1, spice: 'mild', station: 'dessert', popular: 0, image: '/images/stackburg/sundae.webp' },
      { name: 'Caramel Cashew Shake', desc: 'Thick caramel and roasted cashew milkshake.', price: 189, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/shake.webp' },
      { name: 'Nutella Shake', desc: 'Rich, creamy Nutella thick shake.', price: 189, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/shake.webp' },
      { name: 'Oreo Shake', desc: 'Classic crushed Oreo thick shake.', price: 199, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/shake.webp' },
      { name: 'Dry Fruit Shake', desc: 'Creamy dry fruit thick shake.', price: 189, is_veg: 1, spice: 'mild', station: 'drinks', popular: 0, image: '/images/stackburg/shake.webp' },
      { name: 'Pistachio Kunafa Shake', desc: 'Signature royal pistachio kunafa thick shake.', price: 229, is_veg: 1, spice: 'mild', station: 'drinks', popular: 1, image: '/images/stackburg/shake.webp' },
    ],
  },
];

export function ensureStackBurg(db) {
  const now = Date.now();
  let rest = db.prepare('SELECT id FROM restaurants WHERE slug = ?').get('stack-burg');
  let rid;
  if (!rest) {
    const info = db
      .prepare(
        `INSERT INTO restaurants
         (slug, name, tagline, brand_color, currency, address, phone, gstin, cgst_pct, sgst_pct, gst_enabled, upi_id, upi_name, closing_time, wa_owner_phone, created_at)
         VALUES (?, ?, ?, ?, '₹', ?, ?, '', 2.5, 2.5, 1, ?, ?, '22:30', ?, ?)`
      )
      .run(
        'stack-burg',
        'Stack Burg',
        'Stacked differently — Padmavati Nagar Rd, Nandyal',
        '#F15A24',
        'Padmavati Nagar Rd, Saleem Nagar, Nandyala, Andhra Pradesh 518501',
        '919063746260',
        'stackburg@upi',
        'Stack Burg',
        '919063746260',
        now
      );
    rid = Number(info.lastInsertRowid);
  } else {
    rid = rest.id;
  }

  // Ensure tables exist
  const tCount = db.prepare('SELECT COUNT(*) AS c FROM tables WHERE restaurant_id = ?').get(rid).c;
  if (tCount === 0) {
    const insTable = db.prepare(
      'INSERT OR IGNORE INTO tables (restaurant_id, number, label, zone, seats, status) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (let t = 1; t <= 12; t++) {
      insTable.run(rid, t, `Table ${t}`, t <= 6 ? 'Main Hall' : 'Family Zone', t <= 4 ? 2 : 4, 'free');
    }
  }

  // Ensure Owner + Staff accounts exist (use env vars when provided for real production security)
  const ownerEmail = (process.env.STACKBURG_OWNER_EMAIL || 'owner@stackburg.in').toLowerCase().trim();
  const staffEmail = (process.env.STACKBURG_STAFF_EMAIL || 'kitchen@stackburg.in').toLowerCase().trim();
  const ownerPass = process.env.STACKBURG_OWNER_PASSWORD || 'stackburg123';
  const staffPass = process.env.STACKBURG_STAFF_PASSWORD || 'staff123';
  const insUser = db.prepare(
    `INSERT OR IGNORE INTO users (restaurant_id, email, name, role, password_hash, is_default_password, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insUser.run(rid, ownerEmail, 'Stack Burg Owner', 'owner', hashPassword(ownerPass), process.env.STACKBURG_OWNER_PASSWORD ? 0 : 1, now);
  insUser.run(rid, staffEmail, 'Stack Burg Kitchen', 'staff', hashPassword(staffPass), process.env.STACKBURG_STAFF_PASSWORD ? 0 : 1, now);

  // Seed complete Stack Burg menu if empty, OR upgrade any old SVG placeholders to real .webp photos
  const itemCount = db.prepare('SELECT COUNT(*) AS c FROM menu_items WHERE restaurant_id = ?').get(rid).c;
  if (itemCount === 0) {
    const insCat = db.prepare('INSERT INTO categories (restaurant_id, name, name_hi, sort_order) VALUES (?, ?, ?, ?)');
    const insItem = db.prepare(
      `INSERT INTO menu_items
       (restaurant_id, category_id, name, name_hi, description, price, is_veg, is_popular, spice_level, station, image_url, stock_qty, is_available, sort_order, modifiers_json)
       VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 50, 1, ?, ?)`
    );
    let sortItem = 0;
    STACK_BURG_MENU.forEach((cat, cIdx) => {
      const catId = Number(insCat.run(rid, cat.name, cat.name_hi || '', cIdx + 1).lastInsertRowid);
      for (const item of cat.items) {
        insItem.run(
          rid,
          catId,
          item.name,
          item.desc,
          item.price,
          item.is_veg,
          item.popular || 0,
          item.spice || 'mild',
          item.station || 'kitchen',
          item.image,
          sortItem++,
          item.modifiers_json || '[]'
        );
      }
    });
  } else {
    const updImg = db.prepare('UPDATE menu_items SET image_url = ? WHERE restaurant_id = ? AND name = ?');
    for (const cat of STACK_BURG_MENU) {
      for (const item of cat.items) {
        updImg.run(item.image, rid, item.name);
      }
    }
  }
}
