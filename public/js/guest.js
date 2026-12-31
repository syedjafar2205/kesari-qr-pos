import {
  apiFetch,
  applyBrandColor,
  connectEvents,
  esc,
  getSlugFromPath,
  getTableFromPath,
  inr,
  timeAgo,
  toast,
} from '/js/api.js';
import { buzz, flyToCart, launchPaperRocket, spawnBurst } from '/js/motion.js';
// Customer QR menu: NEVER show internal Kitchen / TV / Dashboard / Automation nav bar
// Customers should only see: Menu, Orders, Bill & Pay, and Review.

const slug = getSlugFromPath();
const tableNumber = getTableFromPath();
// (mountRestNav removed so customers only see their menu, orders, bill & review)

// Notify QR Scanner Wall & Owner Dashboard in real time when a guest scans this table QR
fetch(`/api/r/${encodeURIComponent(slug)}/table/${tableNumber}/scan`, { method: 'POST' }).catch(() => {});

// Auto-select Takeaway or Delivery if scanned from Counter/Takeaway QR (?mode=takeaway)
const initUrlMode = new URLSearchParams(window.location.search).get('mode');
const CART_KEY = `kqr_cart_${slug}_t${tableNumber}`;

const state = {
  lang: 'en',
  restaurant: null,
  categories: [],
  items: [],
  promos: [],
  kitchenEtaMins: 12,
  selectedCat: 'all',
  vegOnly: false,
  search: '',
  cart: loadSavedCart(),
  dietaryTags: new Set(),
  servePref: 'Serve as ready',
  isParcel: false,
  orderMode: 'dine_in',
  loyaltyWallet: null,
  redeemPoints: 0,
  promo: null,
  tip: 0,
  splitBy: 2,
  waiterCooldownUntil: 0,
  session: { orders: [], recentClosed: [], summary: { subtotal: 0, discount: 0, tax: 0, tip: 0, total: 0, unpaidTotal: 0 }, alerts: [], upiUri: '', upiQrSvg: '' },
  rating: 5,
  activeTab: 'menu',
  pendingIdemKey: null,
  confirmedPayment: null,
  rejectedPaymentMsg: '',
};

function loadSavedCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function persistCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch {}
}

const i18n = {
  en: {
    tabMenu: 'Menu',
    tabOrders: 'Orders',
    tabBill: 'Bill & Pay',
    tabReview: 'Review',
    dineIn: 'Dine-In',
    takeaway: 'Takeaway',
    delivery: 'Delivery',
    rewards: 'Rewards',
    bookQueue: 'Book / Queue',
    callWaiter: 'Call waiter',
    requestBill: 'Request bill',
    reviewTitle: 'How was your meal?',
    reviewSub: 'We ask every guest the same way — no discounts for stars.',
    add: 'Add',
    soldOut: 'Sold out',
    all: 'All',
    customize: 'Customize / note',
    bestseller: 'Bestseller',
    searchPh: 'Search pizza, burger, biryani, chai…',
  },
  te: {
    tabMenu: 'మెనూ',
    tabOrders: 'ఆర్డర్లు',
    tabBill: 'బిల్ & పే',
    tabReview: 'రివ్యూ',
    dineIn: 'డైన్-ఇన్',
    takeaway: 'టేక్‌అవే',
    delivery: 'డెలివరీ',
    rewards: 'రివార్డులు',
    bookQueue: 'బుక్ / క్యూ',
    callWaiter: 'వెయిటర్ పిలవండి',
    requestBill: 'బిల్ అడగండి',
    reviewTitle: 'భోజనం ఎలా ఉంది?',
    reviewSub: 'మేము ప్రతి అతిథిని ఒకేలా అడుగుతాము — స్టార్స్‌కు డిస్కౌంట్ లేదు.',
    add: 'జోడించండి',
    soldOut: 'అయిపోయింది',
    all: 'అన్నీ',
    customize: 'మార్పులు / నోట్',
    bestseller: 'బెస్ట్ సెల్లర్',
    searchPh: 'పిజ్జా, బర్గర్, బిర్యానీ, చాయ్ వెతకండి…',
  },
};
const t = (k) => (i18n[state.lang] && i18n[state.lang][k]) || i18n.en[k] || k;

function setTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.g-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  ['menu', 'orders', 'bill', 'review'].forEach((n) => {
    const sec = document.getElementById(`tab-${n}`);
    if (n === tab) {
      sec.style.display = '';
      sec.classList.remove('tab-pane-in');
      void sec.offsetWidth;
      sec.classList.add('tab-pane-in');
    } else {
      sec.style.display = 'none';
    }
  });
  updateCartBar();
  if (tab === 'orders') renderOrders();
  if (tab === 'bill') renderBill();
}

const cartCount = () => state.cart.reduce((s, e) => s + e.qty, 0);
const cartSubtotalBase = () => state.cart.reduce((s, e) => s + (e.item.price + e.modExtra) * e.qty, 0);
const parcelFeeTotal = () => state.isParcel ? cartCount() * (Number(state.restaurant?.packing_fee) || 10) : 0;
const itemQtyInCart = (itemId) => state.cart.filter((e) => e.item.id === itemId).reduce((s, e) => s + e.qty, 0);

function fmtCountdown(msLeft) {
  const sec = Math.max(0, Math.ceil(msLeft / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function loadMenu() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`);
  state.restaurant = data.restaurant;
  state.categories = data.categories;
  state.items = data.items;
  state.promos = data.promos || [];
  state.kitchenEtaMins = data.kitchenEtaMins || 12;

  applyBrandColor(data.restaurant.brand_color);
  document.title = `${data.restaurant.name} — Table ${tableNumber}`;
  const nameEl = document.getElementById('rest-name');
  if (slug === 'stack-burg') {
    nameEl.innerHTML = `<span style="display:inline-flex;align-items:center;background:rgba(9,19,16,0.72);padding:5px 12px;border-radius:12px;border:1px solid rgba(255,255,255,0.22)"><img src="/images/stackburg/logo.png" alt="${esc(data.restaurant.name)}" style="height:34px;max-width:190px;width:auto;display:block;object-fit:contain" /></span>`;
  } else {
    nameEl.textContent = data.restaurant.name;
  }
  document.getElementById('table-chip').textContent = `Table ${tableNumber}`;
  document.getElementById('waiter-tbl').textContent = tableNumber;
  document.getElementById('cart-tbl').textContent = tableNumber;
  document.getElementById('pack-fee-lbl').textContent = data.restaurant.packing_fee || 10;
  document.getElementById('eta-chip').textContent = `⏱ ~${state.kitchenEtaMins} min prep`;
  document.getElementById('paper-note').textContent =
    `${data.restaurant.wifi_note || 'Paper menu is always available.'} ${data.restaurant.offline_note || ''}`.trim();
  document.getElementById('pin-field').style.display = data.restaurant.table_pin_enabled ? '' : 'none';

  const ps = document.getElementById('promo-strip');
  if (state.promos.length) {
    ps.style.display = 'flex';
    ps.innerHTML = state.promos
      .map((p) => `<div class="promo-pill" data-promo="${esc(p.code)}">🏷 ${esc(p.code)} • ${esc(p.label)}</div>`)
      .join('');
    ps.querySelectorAll('[data-promo]').forEach((el) => {
      el.onclick = () => {
        document.getElementById('promo-input').value = el.dataset.promo;
        toast(`Code ${el.dataset.promo} ready — apply in cart!`);
      };
    });
  }

  state.cart = state.cart.filter((e) => {
    const fresh = state.items.find((x) => x.id === e.item.id);
    if (!fresh || !fresh.is_available || fresh.stock_qty <= 0) return false;
    e.item = fresh;
    return true;
  });
  persistCart();

  const heroArt = document.getElementById('hero-dish-art');
  if (heroArt && state.items.length >= 2) {
    const picks = state.items.filter((i) => i.is_popular && i.image_url).slice(0, 2);
    const chosen = picks.length >= 2 ? picks : state.items.slice(0, 2);
    heroArt.innerHTML = chosen.map((d) => `<img src="${esc(d.image_url)}" alt="" />`).join('');
  }

  renderCategories();
  renderMenu();
  updateCartBar();
}

async function loadSession() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${tableNumber}/session`);
  state.session = data;
  if (data.kitchenEtaMins) {
    document.getElementById('eta-chip').textContent = `⏱ ~${data.kitchenEtaMins} min prep`;
  }
  document.getElementById('orders-dot').style.display = data.orders.length > 0 ? '' : 'none';
  renderWaiterBanner();
  if (state.activeTab === 'orders') renderOrders();
  if (state.activeTab === 'bill') renderBill();
}

function renderWaiterBanner() {
  const wrap = document.getElementById('waiter-banner');
  const fab = document.getElementById('waiter-fab');
  const alerts = state.session.alerts || [];
  const openAlert = alerts.find((a) => a.status === 'open');
  const recentAck = !openAlert && alerts.find((a) => a.status === 'acknowledged');
  fab.classList.toggle('ringing', Boolean(openAlert));

  if (openAlert) {
    wrap.style.display = '';
    wrap.innerHTML = `<div class="waiter-status-banner"><span class="bell-anim">🔔</span><span>Waiter notified for <strong>${esc(openAlert.reason)}</strong> — waiting for staff confirmation…</span></div>`;
  } else if (recentAck) {
    wrap.style.display = '';
    wrap.innerHTML = `<div class="waiter-status-banner acked"><span>✅</span><span><strong>Staff acknowledged!</strong> Someone is on the way to Table ${tableNumber}.</span></div>`;
  } else {
    wrap.style.display = 'none';
  }
}

function renderCategories() {
  const strip = document.getElementById('cat-strip');
  const allBtn = `<button class="cat-pill ${state.selectedCat === 'all' ? 'active' : ''}" data-cat="all" type="button">${t('all')}</button>`;
  strip.innerHTML =
    allBtn +
    state.categories
      .map((c) => {
        const lbl = state.lang === 'te' && c.name_hi ? c.name_hi : c.name;
        return `<button class="cat-pill ${String(state.selectedCat) === String(c.id) ? 'active' : ''}" data-cat="${c.id}" type="button">${esc(lbl)}</button>`;
      })
      .join('');
  strip.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.onclick = () => {
      state.selectedCat = btn.dataset.cat;
      const heroArt = document.getElementById('hero-dish-art');
  if (heroArt && state.items.length >= 2) {
    const picks = state.items.filter((i) => i.is_popular && i.image_url).slice(0, 2);
    const chosen = picks.length >= 2 ? picks : state.items.slice(0, 2);
    heroArt.innerHTML = chosen.map((d) => `<img src="${esc(d.image_url)}" alt="" />`).join('');
  }

  renderCategories();
      renderMenu();
    };
  });
}

function renderMenu() {
  const list = document.getElementById('menu-list');
  const q = state.search.trim().toLowerCase();
  const filtered = state.items.filter((it) => {
    if (state.selectedCat !== 'all' && String(it.category_id) !== String(state.selectedCat)) return false;
    if (state.vegOnly && !it.is_veg) return false;
    if (q && !`${it.name} ${it.name_hi} ${it.description}`.toLowerCase().includes(q)) return false;
    return true;
  });
  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state"><div class="big">🍽</div><strong>No dishes match</strong><p>Try clearing your filter.</p></div>`;
    return;
  }

  let html = '';
  let staggerIdx = 0;
  for (const cat of state.categories) {
    const catItems = filtered.filter((i) => i.category_id === cat.id);
    if (!catItems.length) continue;
    const catLabel = state.lang === 'te' && cat.name_hi ? cat.name_hi : cat.name;
    html += `<div class="cat-heading"><span>${esc(catLabel)}</span><span style="font-size:12px;color:var(--ink-soft);font-weight:700">${catItems.length}</span></div><div class="g-menu-cards-grid">`;
    for (const it of catItems) {
      const soldOut = !it.is_available || it.stock_qty <= 0;
      const qty = itemQtyInCart(it.id);
      const displayName = state.lang === 'te' && it.name_hi ? it.name_hi : it.name;
      const delay = Math.min(260, staggerIdx * 28);
      staggerIdx++;
      html += `
        <article class="dish-card stagger-in ${soldOut ? 'sold-out' : ''}" style="animation-delay:${delay}ms">
          <img class="dish-img" src="${esc(it.image_url || '/images/veg-thali.jpg')}" alt="${esc(it.name)}" loading="lazy" />
          <div class="dish-info">
            <div class="dish-name-row">
              <span class="veg-dot ${it.is_veg ? '' : 'non-veg'}"></span>
              <span class="dish-name">${esc(displayName)}</span>
            </div>
            <div class="dish-desc">${esc(it.description)}</div>
            <div class="dish-price-row">
              <span class="dish-price tnum">${inr(it.price)}</span>
              ${it.prep_mins ? `<span class="dish-meta-tiny">• ${it.prep_mins}m</span>` : ''}
              ${it.is_popular ? `<span class="pill pill-new" style="font-size:10px;padding:2px 6px">${t('bestseller')}</span>` : ''}
              ${!soldOut && it.stock_qty <= 5 ? `<span class="pill pill-cooking" style="font-size:10px;padding:2px 6px">${it.stock_qty} left</span>` : ''}
            </div>
          </div>
          <div class="dish-ctl">
            ${
              soldOut
                ? `<span class="pill pill-muted">${t('soldOut')}</span>`
                : `<button type="button" class="add-btn" data-add-id="${it.id}">${qty > 0 ? `${t('add')} (${qty})` : t('add')}</button>
                   <button type="button" class="cust-hint" style="background:none;border:0;padding:2px 4px;cursor:pointer;text-decoration:underline" data-note-id="${it.id}">${t('customize')}</button>`
            }
          </div>
        </article>`;
    }
    html += `</div>`;
  }
  list.innerHTML = html;

  list.querySelectorAll('[data-add-id]').forEach((b) => {
    b.onclick = () => {
      const dish = state.items.find((x) => x.id === Number(b.dataset.addId));
      if (!dish) return;
      if (dish.modifiers && dish.modifiers.length > 0) openCustomizer(dish, b);
      else addToCart(dish, [], 0, '', b);
    };
  });
  list.querySelectorAll('[data-note-id]').forEach((b) => {
    b.onclick = () => {
      const dish = state.items.find((x) => x.id === Number(b.dataset.noteId));
      if (dish) openCustomizer(dish, b);
    };
  });
}

function addToCart(dish, modifiers = [], modExtra = 0, note = '', sourceEl = null) {
  const key = `${dish.id}|${[...modifiers].sort().join(',')}|${note}`;
  const existing = state.cart.find((e) => e.key === key);
  if (existing) {
    if (itemQtyInCart(dish.id) + 1 > dish.stock_qty) return toast(`Only ${dish.stock_qty} left for ${dish.name}`, 'err');
    existing.qty++;
  } else {
    state.cart.push({ key, item: dish, qty: 1, modifiers, modExtra, note });
  }
  persistCart();
  if (sourceEl) flyToCart(sourceEl);
  else buzz(12);
  renderMenu();
  updateCartBar();
  const bar = document.querySelector('.cart-bar');
  if (bar) {
    bar.classList.remove('cart-pop');
    void bar.offsetWidth;
    bar.classList.add('cart-pop');
  }
}

function openCustomizer(dish, sourceEl = null) {
  const modGroups = Array.isArray(dish.modifiers) ? dish.modifiers : [];
  const selected = new Map();
  for (const g of modGroups) {
    const s = new Set();
    if (g.required && g.options?.[0]) s.add(g.options[0].label);
    selected.set(g.group, s);
  }
  const sheet = document.getElementById('custom-sheet');
  const body = document.getElementById('custom-sheet-body');
  let quickSpice = '';

  const calcExtra = () => {
    let ex = 0;
    for (const g of modGroups) {
      const s = selected.get(g.group);
      for (const o of g.options) if (s.has(o.label)) ex += Number(o.price) || 0;
    }
    return ex;
  };

  const render = () => {
    const extra = calcExtra();
    body.innerHTML = `
      <div style="display:flex;gap:12px;align-items:center;margin-bottom:10px">
        <img src="${esc(dish.image_url)}" style="width:60px;height:60px;border-radius:12px;object-fit:cover" alt="" />
        <div style="flex:1">
          <h3 style="margin:0;font-size:18px">${esc(dish.name)}</h3>
          <div style="font-size:12.5px;color:var(--ink-muted)">Customise &amp; spice note • ${dish.prep_mins || 10} min</div>
        </div>
        <button class="btn btn-ghost btn-sm" id="close-cust" type="button">✕</button>
      </div>
      ${modGroups
        .map(
          (g) => `<div class="mod-group">
            <div class="mod-group-head"><span>${esc(g.group)}</span><span style="color:var(--ink-soft);font-weight:600">${g.required ? 'Required' : g.type === 'multi' ? 'Select any' : 'Optional'}</span></div>
            ${g.options
              .map((o) => {
                const isSel = selected.get(g.group).has(o.label);
                return `<div class="mod-opt ${isSel ? 'selected' : ''}" data-grp="${esc(g.group)}" data-type="${g.type}" data-lbl="${esc(o.label)}">
                  <span>${isSel ? '● ' : '○ '}${esc(o.label)}</span>
                  <strong class="tnum">${o.price > 0 ? `+${inr(o.price)}` : 'Included'}</strong>
                </div>`;
              })
              .join('')}
          </div>`
        )
        .join('')}
      <div class="mod-group">
        <div class="mod-group-head"><span>Spice / Style</span><span style="color:var(--ink-soft);font-weight:600">Optional</span></div>
        <div class="chip-wrap">
          ${['Non-spicy / Mild', 'Medium Spicy', 'Extra Spicy', 'Jain'].map((sp) => `<button type="button" class="chip-sel ${quickSpice === sp ? 'on' : ''}" data-sp="${sp}">${sp}</button>`).join('')}
        </div>
      </div>
      <div class="field" style="margin-top:8px">
        <label>Special kitchen instruction (optional)</label>
        <input class="input" id="cust-note" placeholder="e.g. No peanuts, less oil, extra hot" style="min-height:38px" />
      </div>
      <button class="btn btn-primary" id="cust-add-btn" style="width:100%;margin-top:14px;min-height:46px" type="button">
        Add item • ${inr(dish.price + extra)}
      </button>
    `;
    body.querySelector('#close-cust').onclick = () => sheet.classList.remove('open');
    body.querySelectorAll('.mod-opt').forEach((el) => {
      el.onclick = () => {
        const s = selected.get(el.dataset.grp);
        if (el.dataset.type === 'single') { s.clear(); s.add(el.dataset.lbl); }
        else { s.has(el.dataset.lbl) ? s.delete(el.dataset.lbl) : s.add(el.dataset.lbl); }
        render();
      };
    });
    body.querySelectorAll('[data-sp]').forEach((el) => {
      el.onclick = () => { quickSpice = quickSpice === el.dataset.sp ? '' : el.dataset.sp; render(); };
    });
    body.querySelector('#cust-add-btn').onclick = () => {
      const labels = [];
      for (const s of selected.values()) for (const l of s) labels.push(l);
      const rawNote = body.querySelector('#cust-note').value.trim();
      const note = [quickSpice, rawNote].filter(Boolean).join(' • ');
      addToCart(dish, labels, calcExtra(), note, sourceEl);
      sheet.classList.remove('open');
    };
  };
  render();
  sheet.classList.add('open');
}

function updateCartBar() {
  const c = cartCount();
  const s = cartSubtotalBase() + parcelFeeTotal();
  document.getElementById('cart-bar-wrap').style.display = state.activeTab === 'menu' && c > 0 ? '' : 'none';
  document.getElementById('cart-bar-text').textContent = `${c} ${c === 1 ? 'item' : 'items'}, ${inr(s)}`;
  document.getElementById('cart-bar-sub').textContent =
    state.session.orders.length > 0 ? `Adds Round ${state.session.orders.length + 1} to Table ${tableNumber}` : `Est. ready in ~${state.kitchenEtaMins} min`;
  renderDesktopCartPanel();
}

function renderDesktopCartPanel() {
  const cntEl = document.getElementById('desk-cart-count');
  const bodyEl = document.getElementById('desk-cart-body');
  const footEl = document.getElementById('desk-cart-foot');
  if (!cntEl || !bodyEl || !footEl) return;
  const c = cartCount();
  cntEl.textContent = `${c} ${c === 1 ? 'item' : 'items'}`;
  if (!c) {
    bodyEl.innerHTML = `<div style="text-align:center;padding:28px 10px;color:var(--ink-soft);font-size:13px"><div style="font-size:34px;margin-bottom:6px">🛒</div><strong>Your tray is empty</strong><p style="margin:4px 0 0">Tap any dish to add it here live.</p></div>`;
    footEl.innerHTML = `<div style="font-size:12px;color:var(--ink-soft);text-align:center">Live ETA: ~${state.kitchenEtaMins} min</div>`;
    return;
  }
  bodyEl.innerHTML = state.cart
    .map(
      (e, idx) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 10px;border:1px solid var(--border);border-radius:14px;background:var(--surface-warm);color:var(--ink)">
        <div style="min-width:0;flex:1">
          <strong style="font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.item.name)}</strong>
          ${e.modifiers.length ? `<small style="color:var(--brand-ink);font-size:10.5px">${esc(e.modifiers.join(', '))}</small>` : ''}
          <div class="tnum" style="font-size:12px;color:var(--ink-muted)">${inr((e.item.price + e.modExtra) * e.qty)}</div>
        </div>
        <div class="qty-stepper" style="min-height:30px">
          <button type="button" data-ddec="${idx}" style="width:24px;height:30px">−</button>
          <span style="min-width:16px;font-size:12px">${e.qty}</span>
          <button type="button" data-dinc="${idx}" style="width:24px;height:30px">+</button>
        </div>
      </div>`
    )
    .join('');
  bodyEl.querySelectorAll('[data-dinc]').forEach((b) => (b.onclick = () => { state.cart[Number(b.dataset.dinc)].qty++; persistCart(); renderMenu(); updateCartBar(); }));
  bodyEl.querySelectorAll('[data-ddec]').forEach((b) => (b.onclick = () => {
    const idx = Number(b.dataset.ddec);
    state.cart[idx].qty--;
    if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
    persistCart(); renderMenu(); updateCartBar();
  }));
  const sub = cartSubtotalBase() + parcelFeeTotal();
  footEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;font-size:15px;margin-bottom:10px">
      <span style="color:var(--ink-muted);font-weight:700">Subtotal</span>
      <strong class="tnum">${inr(sub)}</strong>
    </div>
    <button class="btn btn-primary" id="desk-checkout-btn" type="button" style="width:100%;min-height:46px">Review &amp; Launch Order →</button>
    <small style="display:block;text-align:center;color:var(--ink-soft);margin-top:6px;font-size:11px">Add promo, rewards &amp; spice notes next</small>
  `;
  const btn = document.getElementById('desk-checkout-btn');
  if (btn) btn.onclick = () => { renderCartSheet(); document.getElementById('cart-sheet').classList.add('open'); };
}

function renderCartSheet() {
  const list = document.getElementById('cart-items-list');
  if (!state.cart.length) {
    document.getElementById('cart-sheet').classList.remove('open');
    return;
  }
  list.innerHTML = state.cart
    .map(
      (e, idx) => `<div style="border:1px solid var(--border);border-radius:12px;padding:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div>
            <strong style="font-size:14px">${esc(e.item.name)}</strong>
            ${e.modifiers.length ? `<div style="font-size:11.5px;color:var(--brand-ink)">${esc(e.modifiers.join(', '))}</div>` : ''}
            ${e.note ? `<div style="font-size:11.5px;color:#FBBF24">Note: ${esc(e.note)}</div>` : ''}
            <div style="font-size:12.5px;color:var(--ink-muted)" class="tnum">${inr(e.item.price + e.modExtra)} × ${e.qty} = ${inr((e.item.price + e.modExtra) * e.qty)}</div>
          </div>
          <div class="qty-stepper">
            <button type="button" data-cdec="${idx}">−</button>
            <span>${e.qty}</span>
            <button type="button" data-cinc="${idx}">+</button>
          </div>
        </div>
      </div>`
    )
    .join('');
  list.querySelectorAll('[data-cinc]').forEach((b) => (b.onclick = () => { state.cart[Number(b.dataset.cinc)].qty++; persistCart(); renderCartSheet(); renderMenu(); updateCartBar(); }));
  list.querySelectorAll('[data-cdec]').forEach((b) => (b.onclick = () => {
    const idx = Number(b.dataset.cdec);
    state.cart[idx].qty--;
    if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
    persistCart(); renderCartSheet(); renderMenu(); updateCartBar();
  }));

  const inCartNames = new Set(state.cart.map((e) => e.item.name));
  const recNames = new Set();
  for (const e of state.cart) for (const nm of String(e.item.pairs_with || '').split(',')) if (nm.trim() && !inCartNames.has(nm.trim())) recNames.add(nm.trim());
  const upsells = state.items.filter((i) => recNames.has(i.name) && i.is_available && i.stock_qty > 0).slice(0, 4);
  const upWrap = document.getElementById('upsell-wrap');
  if (upsells.length) {
    upWrap.style.display = '';
    document.getElementById('upsell-rail').innerHTML = upsells
      .map((u) => `<div class="upsell-card"><img src="${esc(u.image_url)}" alt="" /><strong>${esc(u.name)}</strong><div style="display:flex;justify-content:space-between;align-items:center"><span class="tnum" style="font-size:12px;font-weight:700">${inr(u.price)}</span><button class="btn btn-outline btn-sm" style="min-height:24px;padding:0 8px;font-size:11px" data-upadd="${u.id}" type="button">+ Add</button></div></div>`)
      .join('');
    document.querySelectorAll('[data-upadd]').forEach((b) => (b.onclick = () => {
      const d = state.items.find((x) => x.id === Number(b.dataset.upadd));
      if (d) { addToCart(d, [], 0, '', b); renderCartSheet(); }
    }));
  } else upWrap.style.display = 'none';

  const base = cartSubtotalBase();
  const packFee = parcelFeeTotal();
  const sub = base + packFee;
  const promoDisc = state.promo && sub >= (state.promo.min_order || 0) ? state.promo.discount : 0;
  const maxRedeem = state.loyaltyWallet ? Math.min(state.loyaltyWallet.points || 0, Math.floor(sub * 0.5)) : 0;
  const loyDisc = Math.min(state.redeemPoints || 0, maxRedeem);
  const discount = promoDisc + loyDisc;
  const taxable = Math.max(0, sub - discount);
  const r = state.restaurant;
  const taxRate = r && r.gst_enabled ? (Number(r.cgst_pct) + Number(r.sgst_pct)) / 100 : 0;
  const tax = Math.round(taxable * taxRate);
  const total = Math.round(taxable + tax + state.tip);
  const earnEst = Math.floor(total / (Number(r?.loyalty_earn_per_inr) || 20));
  const lBar = document.getElementById('loyalty-cart-bar');
  if (lBar) {
    if (state.loyaltyWallet && maxRedeem > 0) {
      lBar.style.display = 'flex';
      lBar.style.justifyContent = 'space-between';
      lBar.style.alignItems = 'center';
      lBar.innerHTML = `<span>🎁 <strong>${state.loyaltyWallet.points} pts</strong> available</span><button class="btn ${loyDisc > 0 ? 'btn-green' : 'btn-outline'} btn-sm" style="min-height:28px;font-size:11.5px" id="btn-toggle-redeem" type="button">${loyDisc > 0 ? `Redeemed −₹${loyDisc}` : `Redeem −₹${maxRedeem}`}</button>`;
      document.getElementById('btn-toggle-redeem').onclick = () => {
        state.redeemPoints = loyDisc > 0 ? 0 : maxRedeem;
        renderCartSheet();
      };
    } else lBar.style.display = 'none';
  }
  document.getElementById('cart-totals').innerHTML = `
    <div style="display:flex;justify-content:space-between"><span>Items subtotal</span><strong class="tnum">${inr(base)}</strong></div>
    ${packFee > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--ink-muted);margin-top:3px"><span>Parcel / Packing fee</span><span class="tnum">${inr(packFee)}</span></div>` : ''}
    ${promoDisc > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--green);margin-top:3px"><span>Promo (${esc(state.promo.code)})</span><span class="tnum">−${inr(promoDisc)}</span></div>` : ''}
    ${loyDisc > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--green);margin-top:3px"><span>Rewards Points (${loyDisc} pts)</span><span class="tnum">−${inr(loyDisc)}</span></div>` : ''}
    ${r && r.gst_enabled ? `<div style="display:flex;justify-content:space-between;color:var(--ink-muted);margin-top:3px"><span>GST (${r.cgst_pct + r.sgst_pct}%)</span><span class="tnum">${inr(tax)}</span></div>` : ''}
    ${state.tip > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--ink-muted);margin-top:3px"><span>Staff tip</span><span class="tnum">${inr(state.tip)}</span></div>` : ''}
    <div style="display:flex;justify-content:space-between;font-size:18px;margin-top:8px;padding-top:8px;border-top:1px solid var(--border)"><strong>Grand Total</strong><strong class="tnum">${inr(total)}</strong></div>
    ${earnEst > 0 ? `<div style="font-size:11.5px;color:var(--green);margin-top:4px;font-weight:700">✨ Add your 10-digit mobile above to earn +${earnEst} Reward pts!</div>` : ''}
  `;
}

async function submitOrder() {
  const btn = document.getElementById('btn-confirm-order');
  btn.disabled = true;
  btn.textContent = 'Launching to kitchen…';
  if (!state.pendingIdemKey) {
    state.pendingIdemKey = `${tableNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  try {
    const items = state.cart.map((e) => ({ menu_item_id: e.item.id, quantity: e.qty, modifiers: e.modifiers, note: e.note }));
    const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders`, {
      method: 'POST',
      body: {
        table_number: tableNumber,
        idempotency_key: state.pendingIdemKey,
        items,
        serve_pref: state.servePref,
        dietary_tags: [...state.dietaryTags],
        is_parcel: state.isParcel || state.orderMode !== 'dine_in',
        order_mode: state.orderMode,
        delivery_address: document.getElementById('delivery-address')?.value.trim() || '',
        guest_phone: document.getElementById('guest-phone')?.value.trim() || '',
        redeem_points: state.redeemPoints || 0,
        table_pin: document.getElementById('table-pin-input').value.trim(),
        promo_code: state.promo ? state.promo.code : '',
        tip: state.tip,
        guest_name: document.getElementById('guest-name').value.trim(),
        notes: document.getElementById('order-notes').value.trim(),
      },
    });
    state.cart = [];
    persistCart();
    state.promo = null;
    state.tip = 0;
    state.isParcel = false;
    state.redeemPoints = 0;
    state.dietaryTags.clear();
    state.pendingIdemKey = null;
    document.getElementById('parcel-toggle').checked = false;
    document.querySelectorAll('#dietary-chips .chip-sel').forEach((c) => c.classList.remove('on'));
    document.getElementById('cart-sheet').classList.remove('open');
    document.getElementById('order-notes').value = '';
    document.getElementById('promo-input').value = '';
    document.getElementById('promo-feedback').textContent = '';

    await launchPaperRocket({ orderCode: data.order.order_code, etaMins: data.order.eta_mins || 12 });
    await Promise.all([loadSession(), loadMenu()]);
    setTab('orders');
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = '🚀 Launch Order to Kitchen';
  }
}

function renderOrders() {
  const panel = document.getElementById('orders-panel');
  const orders = state.session.orders || [];
  const closed = state.session.recentClosed || [];

  if (!orders.length && !closed.length) {
    panel.innerHTML = `<div class="empty-state"><div class="big">🚀</div><strong>No active orders yet</strong><p>Pick dishes and launch your order — track it live &amp; edit within 120 seconds.</p><button class="btn btn-primary" type="button" id="go-menu-btn">Browse Menu</button></div>`;
    document.getElementById('go-menu-btn').onclick = () => setTab('menu');
    return;
  }

  const steps = ['new', 'cooking', 'ready', 'served'];
  const labels = ['Received', 'Cooking', 'Ready', 'Served'];
  const C = 2 * Math.PI * 14; // circle circumference for 120s ring

  let html = orders
    .map((o) => {
      const idx = steps.indexOf(o.status);
      const pillClass = o.status === 'new' ? 'pill-new' : o.status === 'cooking' ? 'pill-cooking' : 'pill-ready';
      const msLeft = (o.editable_until || 0) - Date.now();
      const canMod = o.status === 'new' && msLeft > 0;
      const winMs = (o.edit_window_sec || 120) * 1000;
      const pct = Math.max(0, Math.min(1, msLeft / winMs));
      const dashOffset = (1 - pct) * C;

      return `
        <div class="order-card stagger-in" data-oid="${o.id}">
          <div class="order-card-head">
            <div>
              <strong>${esc(o.order_code)}</strong>
              ${o.round_num > 1 ? `<span class="pill pill-new" style="font-size:10px;padding:2px 6px;margin-left:4px">Round ${o.round_num}</span>` : ''}
              ${o.is_parcel ? `<span class="pill pill-cooking" style="font-size:10px;padding:2px 6px;margin-left:4px">Parcel</span>` : ''}
              <span style="font-size:11.5px;color:var(--ink-soft);margin-left:4px">${timeAgo(o.created_at)}</span>
            </div>
            <span class="pill ${pillClass}">${labels[idx] || o.status}</span>
          </div>
          <div class="progress-track">${steps.map((_, i) => `<div class="prog-step ${i < idx ? 'done' : i === idx ? 'active' : ''}"></div>`).join('')}</div>
          <div class="prog-labels">${labels.map((l) => `<span>${l}</span>`).join('')}</div>
          ${o.dietary_tags ? `<div style="margin-top:8px;font-size:11.5px;color:#FCA5A5;font-weight:700">⚠ ${esc(o.dietary_tags)}</div>` : ''}
          ${o.serve_pref ? `<div style="font-size:11.5px;color:var(--ink-muted);margin-top:2px">Serving: <strong>${esc(o.serve_pref)}</strong></div>` : ''}
          <div style="margin-top:10px;border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:6px;font-size:13.5px">
            ${o.items.map((it) => `<div style="display:flex;justify-content:space-between"><span>${it.is_ready ? '✅ ' : ''}<strong>${it.quantity}×</strong> ${esc(it.name)}${it.modifiers_text ? `<br><small style="color:var(--brand-ink)">${esc(it.modifiers_text)}</small>` : ''}${it.note ? `<br><small style="color:#FBBF24">${esc(it.note)}</small>` : ''}</span><span class="tnum">${inr(it.price * it.quantity)}</span></div>`).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;margin-top:10px;padding-top:8px;border-top:1px dashed var(--border-strong);font-size:13.5px">
            <span style="color:var(--ink-muted)">Round total</span>
            <strong class="tnum">${inr(o.total)}</strong>
          </div>
          ${
            canMod
              ? `<div class="grace-bar" data-grace="${o.id}" data-until="${o.editable_until}" data-win="${winMs}">
                  <div class="grace-ring-wrap">
                    <svg class="grace-ring" viewBox="0 0 34 34">
                      <circle class="bg" cx="17" cy="17" r="14"/>
                      <circle class="fg" cx="17" cy="17" r="14" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
                    </svg>
                    <span>Edit / cancel left: <strong class="tnum grace-time">${fmtCountdown(msLeft)}</strong></span>
                  </div>
                  <button class="btn btn-dark btn-sm" style="min-height:30px;padding:0 11px;font-size:12px" data-mod-oid="${o.id}" type="button">Edit Order</button>
                </div>`
              : o.status === 'new'
              ? `<div style="font-size:11.5px;color:var(--ink-soft);margin-top:8px">Edit window ended. Tap 🔔 Call waiter for urgent changes.</div>`
              : o.status === 'cooking'
              ? `<div style="font-size:11.5px;color:#FCD34D;margin-top:8px;font-weight:600">👨‍🍳 Chef started cooking — tap 🔔 if you need help.</div>`
              : ''
          }
        </div>`;
    })
    .join('');

  if (orders.length) {
    html += `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <button class="btn btn-outline" type="button" id="add-more-btn">+ Add more dishes</button>
      <button class="btn btn-primary" type="button" id="repeat-last-btn">🔁 Repeat Last Round</button>
    </div>`;
  }

  if (closed.length) {
    html += `<div class="card" style="background:var(--surface-warm);margin-top:6px">
      <strong style="font-size:13.5px">🧾 Recent Paid Receipts (past 1 hr)</strong>
      ${closed
        .map(
          (c) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:12.5px">
            <div><strong>${esc(c.order_code)}</strong> • ${esc(c.invoice_no || '')}<div style="color:var(--ink-soft)">Paid ${esc(c.payment_method)}</div></div>
            <strong class="tnum">${inr(c.total)}</strong>
          </div>`
        )
        .join('')}
      <a class="btn btn-outline btn-sm" style="width:100%;margin-top:8px" href="/r/${esc(slug)}/print/bill/${tableNumber}" target="_blank">View Printable GST Receipt</a>
    </div>`;
  }

  panel.innerHTML = html;

  const addBtn = document.getElementById('add-more-btn');
  if (addBtn) addBtn.onclick = () => setTab('menu');
  const repBtn = document.getElementById('repeat-last-btn');
  if (repBtn) {
    repBtn.onclick = () => {
      const last = orders[orders.length - 1];
      let added = 0;
      for (const it of last.items) {
        const dish = state.items.find((x) => x.id === it.menu_item_id && x.is_available && x.stock_qty > 0);
        if (dish) {
          addToCart(dish, it.modifiers_text ? it.modifiers_text.split(',').map((x) => x.trim()) : [], it.unit_extra || 0, it.note || '');
          added++;
        }
      }
      if (added) {
        toast('Last round copied into your cart!', 'ok');
        renderCartSheet();
        document.getElementById('cart-sheet').classList.add('open');
      } else toast('Those dishes are sold out right now.', 'err');
    };
  }
  panel.querySelectorAll('[data-mod-oid]').forEach((b) => {
    b.onclick = () => openModifySheet(orders.find((o) => o.id === Number(b.dataset.modOid)));
  });
}

function openModifySheet(order) {
  if (!order) return;
  const sheet = document.getElementById('modify-sheet');
  const body = document.getElementById('modify-sheet-body');
  const draft = order.items.map((it) => ({ ...it }));

  const draw = () => {
    body.innerHTML = `
      <div class="modal-head">
        <h3>Edit ${esc(order.order_code)} (120s Window)</h3>
        <button class="btn btn-ghost btn-sm" id="close-mod" type="button">✕</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${draft
          .map(
            (it, idx) => `<div style="border:1px solid var(--border);border-radius:12px;padding:10px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="font-size:14px">${esc(it.name)}</strong>
                <div class="qty-stepper">
                  <button type="button" data-md="${idx}">−</button>
                  <span>${it.quantity}</span>
                  <button type="button" data-mi="${idx}">+</button>
                </div>
              </div>
              <input class="input" data-mn="${idx}" value="${esc(it.note || '')}" placeholder="Edit note (spicy / Jain / no sugar)" style="margin-top:6px;min-height:34px;font-size:12.5px" />
            </div>`
          )
          .join('')}
      </div>
      <div class="field" style="margin-top:10px">
        <label>Overall kitchen note</label>
        <input class="input" id="mod-order-note" value="${esc(order.notes || '')}" style="min-height:36px" />
      </div>
      <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-top:14px">
        <button class="btn btn-red" id="mod-cancel-btn" type="button">Cancel Round</button>
        <button class="btn btn-primary" id="mod-save-btn" type="button">Save Changes</button>
      </div>
    `;
    body.querySelector('#close-mod').onclick = () => sheet.classList.remove('open');
    body.querySelectorAll('[data-mi]').forEach((b) => (b.onclick = () => { draft[Number(b.dataset.mi)].quantity++; draw(); }));
    body.querySelectorAll('[data-md]').forEach((b) => (b.onclick = () => {
      const i = Number(b.dataset.md);
      draft[i].quantity = Math.max(0, draft[i].quantity - 1);
      draw();
    }));
    body.querySelectorAll('[data-mn]').forEach((inp) => (inp.oninput = () => { draft[Number(inp.dataset.mn)].note = inp.value; }));
    body.querySelector('#mod-save-btn').onclick = async () => {
      try {
        await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${order.id}/modify`, {
          method: 'PATCH',
          body: {
            items: draft.map((x) => ({ id: x.id, quantity: x.quantity, note: x.note })),
            notes: body.querySelector('#mod-order-note').value.trim(),
          },
        });
        sheet.classList.remove('open');
        await launchPaperRocket({ orderCode: order.order_code, isUpdate: true });
        await Promise.all([loadSession(), loadMenu()]);
      } catch (e) { toast(e.message, 'err'); }
    };
    body.querySelector('#mod-cancel-btn').onclick = async () => {
      if (!confirm('Cancel this order round completely?')) return;
      try {
        await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${order.id}/guest-cancel`, { method: 'POST' });
        sheet.classList.remove('open');
        toast(`Order ${order.order_code} cancelled & kitchen notified.`, 'info');
        await Promise.all([loadSession(), loadMenu()]);
      } catch (e) { toast(e.message, 'err'); }
    };
  };
  draw();
  sheet.classList.add('open');
}

function renderBill() {
  const panel = document.getElementById('bill-panel');
  const { orders, recentClosed = [], summary, upiUri, upiQrSvg } = state.session;
  const r = state.restaurant || {};

  // Show celebratory Verified Payment Receipt immediately after restaurant confirms!
  if (state.confirmedPayment) {
    const cp = state.confirmedPayment;
    panel.innerHTML = `
      <div class="paid-receipt-card stagger-in">
        <div class="paid-check-circle">✓</div>
        <span class="pill pill-paid">Verified by ${esc(r.name)}</span>
        <h2 style="margin:10px 0 2px;font-size:24px">Payment Confirmed!</h2>
        <div class="tnum" style="font-size:34px;font-weight:900;color:#6EE7B7;margin:4px 0">${inr(cp.amount)}</div>
        <div style="font-size:12.5px;color:var(--ink-muted);margin-bottom:14px">
          Paid via <strong>${esc(String(cp.payment_method || 'UPI').toUpperCase())}</strong>
          ${cp.utr ? ` • UTR: <strong>${esc(cp.utr)}</strong>` : ''}
          <br/>Invoice: <strong>${esc(cp.invoice_no)}</strong> • Confirmed by ${esc(cp.verified_by || 'Cashier')}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <a class="btn btn-outline" href="/r/${esc(slug)}/print/bill/${tableNumber}" target="_blank">🖨 Download / Print GST Receipt</a>
          <button class="btn btn-primary" id="cp-review-btn" type="button">★ Rate Your Meal</button>
          <button class="btn btn-ghost btn-sm" id="cp-done-btn" type="button">Back to Menu</button>
        </div>
      </div>`;
    document.getElementById('cp-review-btn').onclick = () => setTab('review');
    document.getElementById('cp-done-btn').onclick = () => { state.confirmedPayment = null; setTab('menu'); };
    return;
  }

  if (!orders.length) {
    if (recentClosed.length) {
      const last = recentClosed[0];
      panel.innerHTML = `
        <div class="paid-receipt-card">
          <div class="paid-check-circle">✓</div>
          <span class="pill pill-paid">Paid &amp; Verified</span>
          <h3 style="margin:10px 0 4px">Thank you for dining!</h3>
          <div class="tnum" style="font-size:26px;font-weight:900;color:#6EE7B7">${inr(recentClosed.reduce((s, x) => s + x.total, 0))}</div>
          <div style="font-size:12px;color:var(--ink-muted);margin:6px 0 12px">${esc(last.invoice_no || '')} • Paid via ${esc((last.payment_method || 'UPI').toUpperCase())}</div>
          <a class="btn btn-outline" style="width:100%" href="/r/${esc(slug)}/print/bill/${tableNumber}" target="_blank">🖨 View GST Receipt</a>
        </div>`;
      return;
    }
    panel.innerHTML = `<div class="empty-state"><div class="big">🧾</div><strong>Your bill is empty</strong><p>Place an order first — your GST invoice &amp; UPI QR appear here.</p></div>`;
    return;
  }
  const cgst = Math.round(summary.tax / 2);
  const sgst = summary.tax - cgst;
  const allItems = orders.flatMap((o) => o.items);
  const pending = orders.some((o) => o.payment_status === 'pending_verification');
  const rejected = orders.some((o) => o.payment_status === 'rejected');
  const pendingUtr = orders.find((o) => o.upi_utr)?.upi_utr || '';
  const perHead = Math.ceil((summary.unpaidTotal || summary.total) / state.splitBy);

  panel.innerHTML = `
    ${
      pending
        ? `<div class="verify-card stagger-in">
            <div class="verify-spinner"></div>
            <h3 style="margin:0 0 4px;color:#FDE68A">Verifying Payment with Cashier…</h3>
            <p style="margin:0;font-size:13px;color:#FEF3C7">Please keep this screen open. Once the restaurant confirms your <strong>${inr(summary.unpaidTotal)}</strong>${pendingUtr ? ` (UTR: <strong>${esc(pendingUtr)}</strong>)` : ''}, your verified receipt appears here instantly!</p>
          </div>`
        : rejected || state.rejectedPaymentMsg
        ? `<div class="card" style="background:var(--red-soft);border-color:#F87171;color:#FCA5A5">
            <strong>⚠ Payment Not Received Yet</strong>
            <p style="margin:4px 0 0;font-size:12.5px">${esc(state.rejectedPaymentMsg || 'Cashier could not confirm this UPI payment yet. Please check your bank app or pay at the counter.')}</p>
          </div>`
        : ''
    }

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div>
          <strong style="font-size:16px">${esc(r.name)} — Table ${tableNumber}</strong>
          ${r.gstin ? `<div style="font-size:11px;color:var(--ink-soft)">GSTIN: ${esc(r.gstin)} • ${esc(orders[0].invoice_no || '')}</div>` : ''}
        </div>
        <span class="pill ${summary.unpaidTotal === 0 ? 'pill-paid' : pending ? 'pill-cooking' : 'pill-unpaid'}">
          ${summary.unpaidTotal === 0 ? 'Paid' : pending ? 'Verifying UPI' : 'Unpaid'}
        </span>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;margin:12px 0;font-size:13.5px">
        ${allItems.map((it) => `<div style="display:flex;justify-content:space-between"><span>${it.quantity}× ${esc(it.name)}${it.modifiers_text ? `<br><small style="color:var(--ink-soft)">${esc(it.modifiers_text)}</small>` : ''}</span><span class="tnum">${inr(it.price * it.quantity)}</span></div>`).join('')}
      </div>
      <div style="border-top:1px dashed var(--border-strong);padding-top:10px;font-size:13px;display:flex;flex-direction:column;gap:4px">
        <div style="display:flex;justify-content:space-between"><span>Subtotal</span><span class="tnum">${inr(summary.subtotal)}</span></div>
        ${summary.discount > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--green)"><span>Promo Discount</span><span class="tnum">−${inr(summary.discount)}</span></div>` : ''}
        ${r.gst_enabled ? `<div style="display:flex;justify-content:space-between;color:var(--ink-muted)"><span>CGST (${r.cgst_pct}%)</span><span class="tnum">${inr(cgst)}</span></div>
        <div style="display:flex;justify-content:space-between;color:var(--ink-muted)"><span>SGST (${r.sgst_pct}%)</span><span class="tnum">${inr(sgst)}</span></div>` : ''}
        ${summary.tip > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--ink-muted)"><span>Staff Tip</span><span class="tnum">${inr(summary.tip)}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;font-size:18px;margin-top:6px;padding-top:8px;border-top:1px solid var(--border)"><strong>Total Due</strong><strong class="tnum">${inr(summary.unpaidTotal)}</strong></div>
      </div>
      <a class="btn btn-outline btn-sm" style="width:100%;margin-top:12px" href="/r/${esc(slug)}/print/bill/${tableNumber}" target="_blank">🖨 View GST Tax Invoice</a>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <strong style="font-size:13.5px">Split Bill with Friends</strong>
        <span class="tnum" style="font-size:16px;font-weight:900;color:var(--brand)">${inr(perHead)} / person</span>
      </div>
      <div class="chip-grid" id="split-chips">
        ${[2, 3, 4, 5].map((n) => `<button class="chip-sel ${state.splitBy === n ? 'on' : ''}" data-split="${n}" type="button">${n} ways</button>`).join('')}
      </div>
    </div>

    ${
      summary.unpaidTotal > 0 && r.payment_upi_enabled && upiQrSvg && !pending
        ? `<div class="upi-box">
            <span class="pill pill-live">Restaurant's own UPI — 0% commission</span>
            <h3 style="margin:8px 0 2px">Scan &amp; Pay ${inr(summary.unpaidTotal)}</h3>
            <div style="font-size:12px;color:var(--ink-muted)">UPI ID: <strong>${esc(r.upi_id)}</strong></div>
            ${upiQrSvg}
            <div class="field" style="text-align:left;margin:10px 0">
              <label>UPI Ref / UTR # (optional — faster cashier verification)</label>
              <input class="input tnum" id="upi-utr-input" placeholder="e.g. last 4 or 12-digit UTR" style="min-height:38px" />
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button class="btn btn-dark" id="btn-demo-upi-pay" type="button" style="background:#111;color:#fff;min-height:46px">⚡ 1-Tap Demo UPI Pay (${inr(summary.unpaidTotal)})</button>
              <a class="btn btn-primary" href="${esc(upiUri)}">Open GPay / PhonePe / Paytm</a>
              <button class="btn btn-green" id="btn-paid-upi" type="button">I've Paid — Verify with Owner</button>
            </div>
            <small style="display:block;margin-top:8px;font-size:11px;color:var(--ink-soft)">Demo button simulates a live GPay transfer so the owner can confirm right on their Dashboard!</small>
          </div>`
        : ''
    }
  `;

  panel.querySelectorAll('[data-split]').forEach((b) => (b.onclick = () => { state.splitBy = Number(b.dataset.split); renderBill(); }));
  const paidBtn = document.getElementById('btn-paid-upi');
  if (paidBtn) {
    paidBtn.onclick = async () => {
      const utr = (document.getElementById('upi-utr-input')?.value || '').trim();
      state.rejectedPaymentMsg = '';
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${tableNumber}/mark-paid-pending`, {
        method: 'POST',
        body: { utr },
      });
      buzz([20, 30, 20]);
      toast('Payment sent for owner confirmation!', 'ok');
      loadSession();
    };
  }
  const demoPayBtn = document.getElementById('btn-demo-upi-pay');
  if (demoPayBtn) {
    demoPayBtn.onclick = async () => {
      const utr = `UPI${Math.floor(100000000000 + Math.random() * 899999999999)}`;
      demoPayBtn.disabled = true;
      demoPayBtn.textContent = 'Processing demo UPI…';
      state.rejectedPaymentMsg = '';
      await new Promise((r) => setTimeout(r, 650));
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${tableNumber}/mark-paid-pending`, {
        method: 'POST',
        body: { utr },
      });
      buzz([25, 40, 25]);
      toast(`Demo UPI sent (UTR ${utr}) — Owner can now confirm in Dashboard!`, 'ok');
      loadSession();
    };
  }
}

async function sendAlert(alertType, reason) {
  if (alertType === 'waiter' && Date.now() < state.waiterCooldownUntil) {
    const left = Math.ceil((state.waiterCooldownUntil - Date.now()) / 1000);
    return toast(`Waiter was just notified — please wait ${left}s.`, 'info');
  }
  await apiFetch(`/api/r/${encodeURIComponent(slug)}/alerts`, {
    method: 'POST',
    body: { table_number: tableNumber, alert_type: alertType, reason },
  });
  buzz([25, 40, 25]);
  if (alertType === 'waiter') state.waiterCooldownUntil = Date.now() + 45_000;
  toast(alertType === 'bill' ? 'Bill requested! Staff is on the way.' : `Waiter called for ${reason}!`, 'ok');
  loadSession();
}

// Live 1s countdown ticker for 120s edit ring (pure SVG strokeDashoffset — zero layout thrash!)
setInterval(() => {
  if (state.activeTab !== 'orders') return;
  const C = 2 * Math.PI * 14;
  document.querySelectorAll('[data-grace]').forEach((bar) => {
    const until = Number(bar.dataset.until);
    const winMs = Number(bar.dataset.win) || 120000;
    const left = until - Date.now();
    if (left <= 0) {
      renderOrders();
      return;
    }
    const timeEl = bar.querySelector('.grace-time');
    if (timeEl) timeEl.textContent = fmtCountdown(left);
    const fg = bar.querySelector('.fg');
    if (fg) fg.setAttribute('stroke-dashoffset', ((1 - left / winMs) * C).toFixed(1));
  });
}, 1000);

// Wire controls
document.querySelectorAll('.g-tab').forEach((btn) => (btn.onclick = () => setTab(btn.dataset.tab)));
document.getElementById('lang-btn').onclick = () => {
  state.lang = state.lang === 'en' ? 'te' : 'en';
  document.documentElement.lang = state.lang;
  document.getElementById('lang-btn').textContent = state.lang === 'en' ? 'తెలుగు' : 'English';
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  const sInp = document.getElementById('search-input');
  if (sInp) sInp.placeholder = t('searchPh');
  const heroArt = document.getElementById('hero-dish-art');
  if (heroArt && state.items.length >= 2) {
    const picks = state.items.filter((i) => i.is_popular && i.image_url).slice(0, 2);
    const chosen = picks.length >= 2 ? picks : state.items.slice(0, 2);
    heroArt.innerHTML = chosen.map((d) => `<img src="${esc(d.image_url)}" alt="" />`).join('');
  }

  renderCategories();
  renderMenu();
};
document.getElementById('search-input').oninput = (e) => { state.search = e.target.value; renderMenu(); };
document.getElementById('veg-btn').onclick = () => {
  state.vegOnly = !state.vegOnly;
  document.getElementById('veg-btn').classList.toggle('active', state.vegOnly);
  renderMenu();
};
document.getElementById('btn-open-cart').onclick = () => { renderCartSheet(); document.getElementById('cart-sheet').classList.add('open'); };
document.getElementById('btn-close-cart').onclick = () => document.getElementById('cart-sheet').classList.remove('open');
document.getElementById('btn-confirm-order').onclick = submitOrder;
document.getElementById('parcel-toggle').onchange = (e) => { state.isParcel = e.target.checked; renderCartSheet(); updateCartBar(); };

// Order Mode Pills (Dine-In / Takeaway / Delivery)
document.querySelectorAll('#mode-pills [data-mode]').forEach((b) => {
  b.onclick = () => {
    state.orderMode = b.dataset.mode;
    document.querySelectorAll('#mode-pills [data-mode]').forEach((x) => x.classList.toggle('on', x === b));
    state.isParcel = state.orderMode !== 'dine_in';
    const pt = document.getElementById('parcel-toggle');
    if (pt) pt.checked = state.isParcel;
    const da = document.getElementById('delivery-addr-field');
    if (da) da.style.display = state.orderMode === 'delivery' ? '' : 'none';
    const chip = document.getElementById('table-chip');
    if (chip) chip.textContent = state.orderMode === 'dine_in' ? `Table ${tableNumber}` : state.orderMode === 'takeaway' ? '🛍 Takeaway' : '🛵 Delivery';
    updateCartBar();
  };
});

// Loyalty Wallet & 5-Stamp Card Sheet
const loySheet = document.getElementById('loyalty-sheet');
document.getElementById('btn-open-loyalty').onclick = () => loySheet.classList.add('open');
document.getElementById('close-loyalty-sheet').onclick = () => loySheet.classList.remove('open');
document.getElementById('loy-check-btn').onclick = async () => {
  const phone = document.getElementById('loy-phone').value.trim();
  const out = document.getElementById('loy-result');
  try {
    const res = await apiFetch(`/api/r/${encodeURIComponent(slug)}/loyalty?phone=${encodeURIComponent(phone)}`);
    state.loyaltyWallet = res.wallet;
    document.getElementById('guest-phone').value = res.wallet.phone;
    const stamps = Math.min(5, (res.wallet.visits || 0) % 5 || (res.wallet.visits ? 5 : 0));
    out.innerHTML = `<div class="card" style="background:linear-gradient(135deg,var(--navy),#1E293B);color:#fff;text-align:center">
      <div style="font-size:12px;color:#94A3B8;font-weight:700">LOYALTY BALANCE • ${esc(res.wallet.name || res.wallet.phone)}</div>
      <div class="tnum" style="font-size:36px;font-weight:900;color:#FDE68A;margin:4px 0">${res.wallet.points} pts</div>
      <div style="font-size:12px;color:#CBD5E1;margin-bottom:12px">${res.wallet.visits} visits • Worth ${inr(res.wallet.points * res.pointValue)} off</div>
      <div style="display:flex;justify-content:center;gap:8px">
        ${Array.from({ length: 5 }, (_, i) => `<span style="width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-weight:900;background:${i < stamps ? 'var(--brand)' : 'rgba(255,255,255,.12)'};color:#fff">${i < stamps ? '★' : i + 1}</span>`).join('')}
      </div>
      <small style="display:block;margin-top:8px;color:#94A3B8">Auto-applied option unlocked in your cart!</small>
    </div>`;
    renderCartSheet();
  } catch (e) {
    out.innerHTML = `<div style="color:var(--red);font-size:13px">${esc(e.message)}</div>`;
  }
};

// Table Booking & Waitlist Sheet
const bookSheet = document.getElementById('booking-sheet');
document.getElementById('btn-open-booking').onclick = () => bookSheet.classList.add('open');
document.getElementById('close-booking-sheet').onclick = () => bookSheet.classList.remove('open');
document.getElementById('guest-res-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const { reservation } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/reservations`, {
      method: 'POST',
      body: Object.fromEntries(new FormData(e.target).entries()),
    });
    toast(`✅ Table reserved for ${reservation.party_size} at ${reservation.slot_time}!`, 'ok');
    e.target.reset();
    bookSheet.classList.remove('open');
  } catch (err) { toast(err.message, 'err'); }
};
document.getElementById('guest-wait-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const { entry } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/waitlist`, {
      method: 'POST',
      body: Object.fromEntries(new FormData(e.target).entries()),
    });
    document.getElementById('guest-wait-msg').innerHTML = `<div class="pill pill-live" style="width:100%;justify-content:center;padding:10px">🎉 Token <strong>#${entry.token_no}</strong> • Est. wait ~${entry.est_wait_mins} mins</div>`;
    e.target.reset();
  } catch (err) { toast(err.message, 'err'); }
};

document.querySelectorAll('#dietary-chips .chip-sel').forEach((b) => {
  b.onclick = () => {
    const tag = b.dataset.tag;
    if (state.dietaryTags.has(tag)) state.dietaryTags.delete(tag);
    else state.dietaryTags.add(tag);
    b.classList.toggle('on', state.dietaryTags.has(tag));
  };
});
document.querySelectorAll('#serve-chips .chip-sel').forEach((b) => {
  b.onclick = () => {
    state.servePref = b.dataset.serve;
    document.querySelectorAll('#serve-chips .chip-sel').forEach((x) => x.classList.toggle('on', x === b));
  };
});
document.getElementById('btn-apply-promo').onclick = async () => {
  const code = document.getElementById('promo-input').value.trim();
  const fb = document.getElementById('promo-feedback');
  try {
    const res = await apiFetch(`/api/r/${encodeURIComponent(slug)}/promos/validate`, {
      method: 'POST',
      body: { code, subtotal: cartSubtotalBase() + parcelFeeTotal() },
    });
    state.promo = res;
    fb.style.color = 'var(--green)';
    fb.textContent = `✓ ${res.code} applied — you save ${inr(res.discount)}!`;
    renderCartSheet();
  } catch (e) {
    state.promo = null;
    fb.style.color = 'var(--red)';
    fb.textContent = e.message;
    renderCartSheet();
  }
};
document.querySelectorAll('#tip-chips .chip-sel').forEach((b) => {
  b.onclick = () => {
    state.tip = Number(b.dataset.tip);
    document.querySelectorAll('#tip-chips .chip-sel').forEach((x) => x.classList.toggle('on', x === b));
    renderCartSheet();
  };
});

const openWaiterSheet = () => document.getElementById('waiter-sheet').classList.add('open');
document.getElementById('btn-call-waiter').onclick = openWaiterSheet;
document.getElementById('waiter-fab').onclick = openWaiterSheet;
document.getElementById('btn-close-waiter').onclick = () => document.getElementById('waiter-sheet').classList.remove('open');
document.querySelectorAll('#waiter-sheet [data-reason]').forEach((b) => {
  b.onclick = () => { document.getElementById('waiter-sheet').classList.remove('open'); sendAlert('waiter', b.dataset.reason); };
});
document.getElementById('btn-req-bill').onclick = async () => { await sendAlert('bill', 'Requested bill from table'); setTab('bill'); };

document.querySelectorAll('#star-row .star-btn').forEach((btn) => {
  btn.onclick = () => {
    state.rating = Number(btn.dataset.star);
    document.querySelectorAll('#star-row .star-btn').forEach((s) => s.classList.toggle('on', Number(s.dataset.star) <= state.rating));
  };
});
document.querySelectorAll('#review-tags .tag-chip').forEach((c) => (c.onclick = () => c.classList.toggle('on')));
document.getElementById('btn-submit-review').onclick = async () => {
  const tags = [...document.querySelectorAll('#review-tags .tag-chip.on')].map((x) => x.textContent.trim());
  try {
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/reviews`, {
      method: 'POST',
      body: {
        table_number: tableNumber,
        rating: state.rating,
        tags,
        comment: document.getElementById('rev-comment').value.trim(),
        guest_name: document.getElementById('rev-name').value.trim(),
        guest_phone: document.getElementById('rev-phone').value.trim(),
        whatsapp_consent: document.getElementById('rev-consent').checked,
      },
    });
    spawnBurst(window.innerWidth / 2, window.innerHeight * 0.55, 16);
    toast('Thank you for your feedback!', 'ok');
    document.getElementById('rev-comment').value = '';
    document.getElementById('rev-phone').value = '';
    document.getElementById('rev-consent').checked = false;
  } catch (e) { toast(e.message, 'err'); }
};

connectEvents(slug, {
  menu_updated: () => loadMenu(),
  order_updated: (o) => {
    if (!o.table_number || o.table_number === tableNumber) {
      loadSession();
      if (o.status === 'ready') {
        buzz([30, 40, 30, 40]);
        spawnBurst(window.innerWidth / 2, 120, 14);
        toast(`🎉 Your order ${o.order_code} is Ready!`, 'ok');
      }
    }
  },
  order_modified: (o) => { if (o.table_number === tableNumber) loadSession(); },
  order_created: (o) => { if (o.table_number === tableNumber) loadSession(); },
  alert_created: (a) => { if (a.table_number === tableNumber) loadSession(); },
  alert_resolved: (a) => {
    if (a.table_number === tableNumber) {
      buzz(20);
      toast('Staff acknowledged your call — on the way!', 'ok');
      loadSession();
    }
  },
  payment_confirmed: (cp) => {
    if (cp.table_number === tableNumber) {
      state.confirmedPayment = cp;
      state.rejectedPaymentMsg = '';
      buzz([30, 40, 30, 60]);
      spawnBurst(window.innerWidth / 2, window.innerHeight * 0.35, 20);
      toast(`✅ Payment of ${inr(cp.amount)} confirmed by restaurant!`, 'ok');
      setTab('bill');
      loadSession();
    }
  },
  payment_rejected: (rp) => {
    if (rp.table_number === tableNumber) {
      state.rejectedPaymentMsg = rp.reason;
      buzz([60, 40, 60]);
      toast('Payment not received yet — please check Bill tab.', 'err');
      setTab('bill');
      loadSession();
    }
  },
  tables_updated: () => loadSession(),
});

if (window.location.hash === '#review') setTab('review');
if (window.location.hash === '#bill') setTab('bill');
loadMenu()
  .then(loadSession)
  .then(() => {
    if (initUrlMode === 'takeaway' || initUrlMode === 'delivery') {
      const modeBtn = document.querySelector(`#mode-pills [data-mode="${initUrlMode}"]`);
      if (modeBtn) modeBtn.click();
    }
  })
  .catch((e) => toast(e.message, 'err'));
