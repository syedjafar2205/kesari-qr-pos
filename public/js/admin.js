import {
  apiFetch,
  applyBrandColor,
  connectEvents,
  esc,
  formatDate,
  formatTime,
  getSlugFromPath,
  inr,
  timeAgo,
  toast,
} from '/js/api.js';
import { animateNumber } from '/js/motion.js';
import { mountRestNav } from '/js/rest-nav.js?v=33';
import { renderIsometricFloorSvg, TABLES_PER_FLOOR_PAGE } from '/js/floor-iso.js';
import {
  renderAnalyticsPro,
  renderInventoryPnL,
  renderBookings,
  renderStaffShifts,
  renderCampaigns,
} from '/js/admin-pro.js?v=10';

let draftModifiers = [];

let floorViewMode = 'iso'; // 'iso' | 'grid'
let selectedIsoTable = 7;
let floorPage = 1;

let slug = getSlugFromPath();
const initialViewParam = new URLSearchParams(window.location.search).get('view');
mountRestNav({ active: initialViewParam === 'menu' ? 'menu' : 'dashboard' });
let currentUser = null;
let currentView = initialViewParam || 'overview';
let es = null;
let cachedMenu = null;
let cachedDash = null;

const root = document.getElementById('view-root');

function isOwner() {
  return currentUser && currentUser.role === 'owner';
}

async function checkAuth() {
  try {
    const me = await apiFetch('/api/auth/me');
    currentUser = me.user;
    showApp();
  } catch {
    document.getElementById('login-view').style.display = 'grid';
    document.getElementById('app-view').style.display = 'none';
  }
}

const STAFF_ALLOWED_VIEWS = new Set(['tables', 'orders', 'pos', 'bookings', 'kitchen', 'display']);
const DEMO_SLUGS = new Set(['kesari-cafe', 'ember-and-bun', 'nizams-biryani']);

function applyRoleVisibility() {
  const owner = isOwner();
  document.querySelectorAll('.sb-nav[data-view]').forEach((btn) => {
    const view = btn.dataset.view;
    btn.style.display = owner || STAFF_ALLOWED_VIEWS.has(view) ? '' : 'none';
  });
  const autoLink = document.getElementById('sb-automation-link');
  const qrLink = document.getElementById('sb-qr-link');
  const mobAutoLink = document.getElementById('mob-automation-link');
  const mobQrLink = document.getElementById('mob-qr-link');
  if (autoLink) autoLink.style.display = owner ? '' : 'none';
  if (qrLink) qrLink.style.display = owner ? '' : 'none';
  if (mobAutoLink) mobAutoLink.style.display = owner ? '' : 'none';
  if (mobQrLink) mobQrLink.style.display = owner ? '' : 'none';
  // Also hide top-bar QR Codes tab for employee (staff) logins
  document.querySelectorAll('.rnav-tab').forEach((tab) => {
    if (tab.getAttribute('href')?.includes('view=qr')) {
      tab.style.display = owner ? '' : 'none';
    }
  });
  if (!owner && !STAFF_ALLOWED_VIEWS.has(currentView)) {
    currentView = 'tables';
  }
  document.querySelectorAll('.sb-nav[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === currentView);
  });
}

async function showApp() {
  document.getElementById('login-view').style.display = 'none';
  document.getElementById('app-view').style.display = 'grid';
  const dock = document.getElementById('mobile-dock');
  if (dock) dock.style.display = '';
  const roleLabel = isOwner() ? 'Owner' : 'Staff';
  const cleanUserName = String(currentUser.name || '').replace(/\s*\((owner|staff|cashier|manager)\)\s*$/i, '').trim() || currentUser.name;
  document.getElementById('sb-role').textContent = `${cleanUserName} (${roleLabel})`;
  applyRoleVisibility();
  await loadRestaurantSwitcher();
  setupSSE();
  renderView(currentView);
}

async function loadRestaurantSwitcher() {
  const sel = document.getElementById('rest-switcher');
  let active = null;
  if (DEMO_SLUGS.has(slug)) {
    const { restaurants } = await apiFetch('/api/restaurants');
    sel.style.display = '';
    sel.innerHTML = restaurants
      .map((r) => `<option value="${esc(r.slug)}" ${r.slug === slug ? 'selected' : ''}>${esc(r.name)}</option>`)
      .join('');
    sel.onchange = () => {
      slug = sel.value;
      setupSSE();
      renderView(currentView);
    };
    active = restaurants.find((r) => r.slug === slug) || restaurants[0];
    if (active) slug = active.slug;
  } else {
    // Real restaurant (e.g., Stack Burg or any tenant): lock switcher to THIS restaurant only
    sel.style.display = 'none';
    try {
      const info = await apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`);
      active = info.restaurant;
    } catch {}
  }
  if (active) {
    applyBrandColor(active.brand_color);
    const sbDot = document.getElementById('sb-dot');
    const sbName = document.getElementById('sb-name');
    if (slug === 'stack-burg') {
      sbDot.style.display = 'none';
      sbName.innerHTML = `<img src="/images/stackburg/logo.png" alt="${esc(active.name)}" style="height:26px;width:auto;display:block;object-fit:contain" />`;
    } else {
      sbDot.style.display = '';
      sbDot.textContent = active.name.charAt(0).toUpperCase();
      sbName.textContent = active.name;
    }
    const restBase = window.__ZAVLO_TENANT__ && !window.location.pathname.startsWith(`/${window.__ZAVLO_TENANT__}`) ? '' : `/${encodeURIComponent(slug)}`;
    const kLink = document.getElementById('sb-kitchen-link');
    const dLink = document.getElementById('sb-display-link');
    const aLink = document.getElementById('sb-automation-link');
    const qLink = document.getElementById('sb-qr-link');
    if (kLink) { kLink.href = `${restBase}/dashboard?view=kitchen`; kLink.removeAttribute('target'); kLink.onclick = (e) => { e.preventDefault(); renderView('kitchen'); }; }
    if (dLink) { dLink.href = `${restBase}/dashboard?view=display`; dLink.removeAttribute('target'); dLink.onclick = (e) => { e.preventDefault(); renderView('display'); }; }
    if (aLink) { aLink.href = `${restBase}/dashboard?view=automation`; aLink.removeAttribute('target'); aLink.onclick = (e) => { e.preventDefault(); renderView('automation'); }; }
    if (qLink) { qLink.href = `${restBase}/dashboard?view=qr`; qLink.removeAttribute('target'); qLink.onclick = (e) => { e.preventDefault(); renderView('qr'); }; }
  }
}

function setupSSE() {
  if (es) es.close();
  es = connectEvents(slug, {
    order_created: (o) => {
      toast(`New order: Table ${o.table_number} (${inr(o.total)})`, 'ok');
      if (['overview', 'tables', 'orders'].includes(currentView)) renderView(currentView);
    },
    order_updated: () => {
      if (['overview', 'tables', 'orders'].includes(currentView)) renderView(currentView);
    },
    alert_created: (a) => {
      toast(`${a.alert_type === 'bill' ? 'Bill requested' : 'Waiter called'}: Table ${a.table_number}`, 'err');
      if (['overview', 'tables'].includes(currentView)) renderView(currentView);
    },
    payment_pending: (p) => {
      toast(`Verify UPI payment: Table ${p.table_number} (${inr(p.amount)})${p.utr ? ` • UTR ${p.utr}` : ''}`, 'err');
      if (['overview', 'tables'].includes(currentView)) renderView(currentView);
    },
    tables_updated: () => {
      if (['overview', 'tables'].includes(currentView)) renderView(currentView);
    },
    table_scanned: (ev) => {
      toast(`Table ${ev.tableNumber} QR scanned live!`, 'info');
      if (currentView === 'tables') {
        selectedIsoTable = Number(ev.tableNumber) || selectedIsoTable;
        renderView('tables');
      }
    },
    whatsapp: () => {
      if (currentView === 'whatsapp') renderView('whatsapp');
    },
    review_created: () => {
      if (currentView === 'reviews' || currentView === 'overview') renderView(currentView);
    },
    bookings_updated: () => {
      if (currentView === 'bookings') renderView('bookings');
    },
  });
}

function toggleDashboardFullscreen(force) {
  const shell = document.getElementById('app-view');
  if (!shell) return;
  const next = force !== undefined ? Boolean(force) : !shell.classList.contains('is-fullscreen');
  shell.classList.toggle('is-fullscreen', next);
  document.body.classList.toggle('dash-fullscreen', next);
  const btn = document.getElementById('toggle-fs-btn');
  if (btn) btn.textContent = next ? '✕ Exit Full Screen' : '⛶ Full Screen';
  const topBtn = document.getElementById('global-fs-btn');
  if (topBtn) topBtn.textContent = next ? '✕ Exit Full Screen' : '⛶ Full Screen';
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('dash-fullscreen')) {
    toggleDashboardFullscreen(false);
  }
});

// Add one quiet Full Screen toggle at the top of the main workspace
(function mountGlobalFsButton() {
  const main = document.querySelector('.admin-main');
  if (!main || document.getElementById('global-fs-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'global-fs-bar';
  bar.className = 'admin-fs-bar no-print';
  bar.style.cssText = 'display:flex;justify-content:flex-end;margin-bottom:8px';
  bar.innerHTML = '<button class="admin-fs-btn" id="global-fs-btn" type="button">⛶ Full Screen</button>';
  main.prepend(bar);
  document.getElementById('global-fs-btn').onclick = () => toggleDashboardFullscreen();
})();

function renderView(view) {
  currentView = view;
  document.querySelectorAll('.sb-nav[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  document.querySelectorAll('.dock-btn[data-dock]').forEach((b) => {
    b.classList.toggle('active', b.dataset.dock === view);
  });
  const embedBase = () => {
    return window.__ZAVLO_TENANT__ && !window.location.pathname.startsWith(`/${window.__ZAVLO_TENANT__}`) ? '' : `/${encodeURIComponent(slug)}`;
  };
  const renderEmbed = (suffix, title) => {
    const src = `${embedBase()}${suffix}`;
    const isFs = document.getElementById('app-view')?.classList.contains('is-fullscreen');
    root.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap">
        <h2 style="margin:0;font-size:20px">${esc(title)}</h2>
        <button class="admin-fs-btn" id="toggle-fs-btn" type="button">${isFs ? '✕ Exit Full Screen' : '⛶ Full Screen'}</button>
      </div>
      <iframe src="${esc(src)}" title="${esc(title)}" style="width:100%;height:calc(100dvh - 150px);min-height:540px;border:1px solid var(--border);border-radius:18px;background:var(--bg)"></iframe>
    `;
    const btn = document.getElementById('toggle-fs-btn');
    if (btn) btn.onclick = () => toggleDashboardFullscreen();
  };
  const map = {
    overview: renderOverview,
    analytics: () => renderAnalyticsPro(root, slug),
    tables: renderTables,
    bookings: () => renderBookings(root, slug),
    pos: renderWaiterPos,
    orders: renderOrders,
    menu: renderMenuManager,
    inventory: () => renderInventoryPnL(root, slug, isOwner()),
    staff: () => renderStaffShifts(root, slug),
    promos: renderPromos,
    campaigns: () => renderCampaigns(root, slug, isOwner()),
    whatsapp: renderWhatsApp,
    reviews: renderReviews,
    zreport: renderZReport,
    reports: renderMonthlyReport,
    settings: renderSettings,
    kitchen: () => renderEmbed('/kitchen', 'Kitchen Display (KDS)'),
    display: () => renderEmbed('/display', 'TV Pickup Board'),
    automation: () => renderEmbed('/automation', 'Automation Flow'),
    qr: () => renderEmbed('/qr', 'Live Table QR Codes'),
  };
  (map[view] || renderOverview)();
  root.classList.remove('view-enter');
  void root.offsetWidth;
  root.classList.add('view-enter');
}

function renderHourlyChart(hourly) {
  const slice = hourly.slice(9, 23);
  const max = Math.max(1, ...slice.map((h) => h.sales));
  return `<div class="bar-chart">${slice
    .map((h) => {
      const pct = Math.max(4, Math.round((h.sales / max) * 100));
      const peak = h.sales === max && max > 1;
      const lbl = h.hour === 12 ? '12p' : h.hour > 12 ? `${h.hour - 12}p` : `${h.hour}a`;
      return `<div class="bar-col" title="${lbl}: ${inr(h.sales)} (${h.orders} orders)">
        <div class="bar-fill ${peak ? 'peak' : ''}" style="height:${pct}%"></div>
        <span class="bar-lbl">${lbl}</span>
      </div>`;
    })
    .join('')}</div>`;
}

// ---------- VIEW: OVERVIEW ----------
async function renderOverview() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/dashboard`);
  cachedDash = data;
  applyBrandColor(data.restaurant.brand_color);
  document.getElementById('sb-name').textContent = data.restaurant.name;
  document.getElementById('default-pw-warn').style.display = data.securityWarnings.defaultPasswordInUse ? 'flex' : 'none';

  const { stats, alerts, lowStock, reviewStats } = data;
  root.innerHTML = `
    <div class="admin-head">
      <div>
        <h1>Today at ${esc(data.restaurant.name)}</h1>
        <p>Live overview • updates automatically as guests scan &amp; order</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <a class="btn btn-outline btn-sm" href="/r/${esc(slug)}/table/7" target="_blank">Open Table 7</a>
        <a class="btn btn-dark btn-sm" href="/demo">5-Min Pitch Console</a>
      </div>
    </div>

    ${(() => {
      const pendingTables = [...new Set(data.openOrders.filter((o) => o.payment_status === 'pending_verification').map((o) => o.table_number))];
      if (!pendingTables.length) return '';
      return `<div class="card" style="background:rgba(245,158,11,0.14);border:2px solid #F59E0B;color:#FEF3C7;margin-bottom:16px">
        <strong style="color:#FCD34D">Verify Incoming UPI Payments (${pendingTables.length})</strong>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
          ${pendingTables
            .map((tn) => {
              const tOrders = data.openOrders.filter((o) => o.table_number === tn && o.payment_status === 'pending_verification');
              const amt = tOrders.reduce((s, o) => s + o.total, 0);
              const utr = tOrders.find((o) => o.upi_utr)?.upi_utr || '';
              return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;background:var(--surface);color:var(--ink);padding:10px 12px;border-radius:12px;border:1px solid rgba(245,158,11,0.35);flex-wrap:wrap">
                <div><strong>Table ${tn}</strong> • <span class="tnum" style="font-weight:900">${inr(amt)}</span>${utr ? ` • UTR: <code>${esc(utr)}</code>` : ' • Check bank app'}</div>
                <div style="display:flex;gap:8px">
                  <button class="btn btn-green btn-sm" data-confirm-pay="${tn}" type="button">Confirm Received</button>
                  <button class="btn btn-red btn-sm" data-reject-pay="${tn}" type="button">✕ Not Received</button>
                </div>
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
    })()}

    ${
      alerts.length
        ? `<div class="card" style="background:rgba(245,158,11,0.14);border-color:var(--amber);color:#FEF3C7;margin-bottom:16px">
            <strong>Open Table Alerts (${alerts.length})</strong>
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
              ${alerts
                .map(
                  (a) => `<span class="pill pill-alert">${a.alert_type === 'bill' ? 'Bill' : 'Waiter'} • Table ${a.table_number}: ${esc(a.reason)} <button class="btn btn-sm" style="min-height:22px;padding:0 8px;margin-left:4px;background:#F4F2EC;color:#091310;font-weight:700" data-ack="${a.id}" type="button">Done</button></span>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }

    <div class="kpi-grid">
      <div class="kpi-card stagger-in"><small>Today's Sales</small><strong class="tnum" id="kpi-sales">${inr(stats.totalSales)}</strong><span>${inr(stats.paidSales)} collected</span></div>
      <div class="kpi-card stagger-in" style="animation-delay:45ms"><small>Orders Today</small><strong class="tnum" id="kpi-orders">${stats.ordersCount}</strong><span>Avg bill ${inr(stats.avgOrderValue)}</span></div>
      <div class="kpi-card stagger-in" style="animation-delay:90ms"><small>Open Tables</small><strong class="tnum" id="kpi-tables">${stats.openTables}</strong><span>of ${data.tables.length} tables</span></div>
      <div class="kpi-card stagger-in" style="animation-delay:135ms"><small>Guest Rating</small><strong class="tnum">${reviewStats.avgRating || '—'} ★</strong><span>${reviewStats.count} reviews (${reviewStats.consentedCount} WA opt-in)</span></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h3 style="margin:0">Hourly Sales (9 AM to 10 PM)</h3>
          <span class="pill pill-live">Live</span>
        </div>
        ${renderHourlyChart(stats.hourly)}
      </div>
      <div class="card">
        <h3 style="margin:0 0 10px">Top Dishes Today</h3>
        ${
          stats.topDishes.length
            ? stats.topDishes
                .map(
                  (d, i) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:13.5px">
                    <span><strong>#${i + 1}</strong> ${esc(d.name)}</span>
                    <span class="tnum"><strong>${d.qty}</strong> sold • ${inr(d.revenue)}</span>
                  </div>`
                )
                .join('')
            : '<p style="color:var(--ink-muted)">No orders yet today.</p>'
        }
      </div>
    </div>

    <div class="grid-even">
      <div class="card">
        <h3 style="margin:0 0 10px">Payment Breakdown</h3>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;font-size:13.5px">
          <div style="padding:10px;background:var(--surface-warm);border-radius:10px">UPI <strong class="tnum" style="display:block;font-size:18px">${inr(stats.paySplit.upi)}</strong></div>
          <div style="padding:10px;background:var(--surface-warm);border-radius:10px">Cash <strong class="tnum" style="display:block;font-size:18px">${inr(stats.paySplit.cash)}</strong></div>
          <div style="padding:10px;background:var(--surface-warm);border-radius:10px">Card <strong class="tnum" style="display:block;font-size:18px">${inr(stats.paySplit.card)}</strong></div>
          <div style="padding:10px;background:var(--red-soft);border-radius:10px;color:var(--red)">Unpaid Open <strong class="tnum" style="display:block;font-size:18px">${inr(stats.paySplit.unpaid)}</strong></div>
        </div>
      </div>
      <div class="card">
        <h3 style="margin:0 0 10px">Low Stock &amp; Sold Out</h3>
        ${
          lowStock.length
            ? lowStock
                .map(
                  (i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13.5px">
                    <span>${esc(i.name)}</span>
                    <span class="pill ${i.is_available ? 'pill-cooking' : 'pill-alert'}">${i.is_available ? `${i.stock_qty} left` : 'Sold out'}</span>
                  </div>`
                )
                .join('')
            : '<p style="color:var(--green)">All dishes are well stocked.</p>'
        }
      </div>
    </div>
  `;

  animateNumber(document.getElementById('kpi-sales'), stats.totalSales, (v) => inr(v), 520);
  animateNumber(document.getElementById('kpi-orders'), stats.ordersCount, (v) => String(Math.round(v)), 420);
  animateNumber(document.getElementById('kpi-tables'), stats.openTables, (v) => String(Math.round(v)), 360);

  root.querySelectorAll('[data-ack]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/alerts/${b.dataset.ack}/ack`, { method: 'PATCH' });
      renderOverview();
    };
  });
  root.querySelectorAll('[data-confirm-pay]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${b.dataset.confirmPay}/confirm-payment`, {
        method: 'POST',
        body: { payment_method: 'upi' },
      });
      toast(`Payment verified for Table ${b.dataset.confirmPay}! Guest received live receipt.`, 'ok');
      renderOverview();
    };
  });
  root.querySelectorAll('[data-reject-pay]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${b.dataset.rejectPay}/reject-payment`, {
        method: 'POST',
        body: { reason: 'Payment not received yet in bank account. Please double-check or pay at counter.' },
      });
      toast(`Guest at Table ${b.dataset.rejectPay} notified to re-check payment.`, 'info');
      renderOverview();
    };
  });
}

// ---------- VIEW: ANIMATED GRAPHICAL FLOOR PLAN & BILLING ----------
async function renderTables() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/dashboard`);
  cachedDash = data;
  const openByTable = new Map();
  for (const o of data.openOrders) {
    if (!openByTable.has(o.table_number)) openByTable.set(o.table_number, []);
    openByTable.get(o.table_number).push(o);
  }
  const waiterAlertTables = new Set(data.alerts.filter((a) => a.alert_type === 'waiter').map((a) => a.table_number));
  const zones = [...new Set(data.tables.map((t) => t.zone || 'Main Hall'))];

  const chairsHtml = (seats, seated) => {
    const pos = seats <= 2 ? ['left', 'right'] : seats <= 4 ? ['top-1', 'top-2', 'bot-1', 'bot-2'] : ['top-1', 'top-2', 'bot-1', 'bot-2', 'left', 'right'];
    return pos.map((c, i) => `<span class="chair ${c} ${seated && i < seated ? 'seated' : ''}"></span>`).join('');
  };

  const steamSvg = `<svg class="tbl-steam steam-icon" width="38" height="24" viewBox="0 0 38 24" fill="none">
    <path d="M10 20 C7 14 13 10 10 4" stroke="#F26B1D" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M19 20 C16 14 22 10 19 4" stroke="#F26B1D" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M28 20 C25 14 31 10 28 4" stroke="#F26B1D" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;

  root.innerHTML = `
    <div class="admin-head">
      <div>
        <h1>Live Floor Plan &amp; Billing</h1>
        <p>Interactive 3D isometric cafe room: click any table to bill, move, print, or mark clean</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <div class="station-tabs" style="display:inline-flex;background:var(--surface-muted);padding:3px;border-radius:99px">
          <button class="btn btn-sm ${floorViewMode === 'iso' ? 'btn-dark' : 'btn-ghost'}" id="mode-iso-btn" type="button" style="min-height:30px">3D Room</button>
          <button class="btn btn-sm ${floorViewMode === 'grid' ? 'btn-dark' : 'btn-ghost'}" id="mode-grid-btn" type="button" style="min-height:30px">☰ Cards</button>
        </div>
        ${isOwner() ? `<button class="btn btn-outline btn-sm" id="btn-set-tables" type="button">Tables: ${data.tables.length}</button>` : ''}
        ${isOwner() ? `<button class="btn btn-primary btn-sm" id="btn-open-qrs" type="button">Print Table QRs</button>` : ''}
      </div>
    </div>

    <div class="floor-legend">
      <span><i class="legend-dot" style="background:var(--green)"></i>Free</span>
      <span><i class="legend-dot" style="background:var(--orange)"></i>Occupied (steaming pot)</span>
      <span><i class="legend-dot" style="background:var(--amber-dark)"></i>Bill Requested</span>
      <span><i class="legend-dot" style="background:var(--red-dark)"></i>Waiter Calling (rippling)</span>
      <span><i class="legend-dot" style="background:var(--blue-dark);color:var(--ink-strong)"></i>Needs Cleaning</span>
    </div>

    ${
      floorViewMode === 'iso'
        ? (() => {
            const selTbl = data.tables.find((x) => x.number === selectedIsoTable) || data.tables[0];
            const selOrders = selTbl ? openByTable.get(selTbl.number) || [] : [];
            const selTotal = selOrders.reduce((s, o) => s + o.total, 0);
            const selCalling = selTbl ? waiterAlertTables.has(selTbl.number) : false;
            const selItems = selOrders.flatMap((o) => o.items);
            const selCallingAlert = selTbl ? data.alerts.find((a) => a.table_number === selTbl.number && a.alert_type === 'waiter') : null;
            const selStatusLbl = selCalling ? 'Waiter Calling!' : selTbl.status === 'bill_requested' ? 'Bill Requested' : selTbl.status === 'needs_cleaning' ? 'Needs Cleaning' : selTbl.status === 'occupied' ? 'Occupied' : 'Free';
            const selPill = selCalling ? 'pill-alert' : selTbl.status === 'bill_requested' ? 'pill-cooking' : selTbl.status === 'occupied' ? 'pill-new' : 'pill-paid';

            const totalPages = Math.max(1, Math.ceil(data.tables.length / TABLES_PER_FLOOR_PAGE));
            if (floorPage > totalPages) floorPage = 1;
            const pagerHtml =
              totalPages > 1
                ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;background:var(--iso-bar-bg);border-top:1px solid var(--iso-border);flex-wrap:wrap">
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      ${Array.from({ length: totalPages }, (_, i) => {
                        const p = i + 1;
                        const slice = data.tables.slice(i * TABLES_PER_FLOOR_PAGE, p * TABLES_PER_FLOOR_PAGE);
                        const hasCall = slice.some((tt) => waiterAlertTables.has(tt.number) || tt.status === 'bill_requested');
                        const rangeLbl = `T${slice[0].number}–T${slice[slice.length - 1].number}`;
                        return `<button class="btn btn-sm ${floorPage === p ? 'btn-primary' : 'btn-outline'}" style="${floorPage === p ? '' : 'background:#231B16;color:var(--ink);border-color:#3A2C23'}min-height:32px" data-fpage="${p}" type="button">Page ${p} (${rangeLbl})${hasCall ? ' • ' : ''}</button>`;
                      }).join('')}
                    </div>
                    <div style="display:flex;gap:6px">
                      <button class="btn btn-outline btn-sm" style="background:var(--iso-btn-bg);color:var(--ink);border-color:var(--iso-border);min-height:32px" id="fpage-prev" ${floorPage <= 1 ? 'disabled' : ''} type="button">Prev</button>
                      <button class="btn btn-outline btn-sm" style="background:var(--iso-btn-bg);color:var(--ink);border-color:var(--iso-border);min-height:32px" id="fpage-next" ${floorPage >= totalPages ? 'disabled' : ''} type="button">Next</button>
                    </div>
                  </div>`
                : '';

            return `<div class="iso-layout">
              <div class="iso-stage-wrap">
                <div class="swipe-hint">Swipe sideways to explore the full 3D cafe floor</div>
                ${renderIsometricFloorSvg({
                  restaurantName: data.restaurant.name,
                  tables: data.tables,
                  openByTable,
                  waiterAlertTables,
                  selectedTable: selTbl.number,
                  page: floorPage,
                })}
                ${pagerHtml}
              </div>
              <aside class="iso-inspector">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                  <h2 style="margin:0;font-size:24px">Table ${selTbl.number}</h2>
                  <span class="pill ${selPill}">${selStatusLbl}</span>
                </div>
                <div style="font-size:12.5px;color:var(--ink-soft);margin-bottom:14px">${esc(selTbl.label)} • ${esc(selTbl.zone)} • ${selTbl.seats} seats${selTbl.opened_at ? ` • <strong>${timeAgo(selTbl.opened_at)}</strong>` : ''}</div>
                ${
                  selCallingAlert
                    ? `<div style="background:var(--red-soft);border:1.5px solid #F87171;border-radius:12px;padding:10px;margin-bottom:12px">
                        <strong style="color:var(--red);font-size:13px">Waiter Call: ${esc(selCallingAlert.reason)}</strong>
                        <button class="btn btn-green btn-sm" style="width:100%;margin-top:8px" data-ack-tbl="${selCallingAlert.id}" type="button">Send Waiter / Acknowledge</button>
                      </div>`
                    : ''
                }
                ${
                  selOrders.length
                    ? `<div class="tnum" style="font-size:30px;font-weight:900;margin-bottom:10px">${inr(selTotal)}</div>
                       <div style="border-top:1px solid var(--border);border-bottom:1px solid var(--border);padding:10px 0;margin-bottom:14px;display:flex;flex-direction:column;gap:5px;font-size:13px;max-height:200px;overflow-y:auto">
                         ${selItems.map((it) => `<div style="display:flex;justify-content:space-between"><span>${it.is_ready ? '' : ''}<strong>${it.quantity}×</strong> ${esc(it.name)}</span><span class="tnum">${inr(it.price * it.quantity)}</span></div>`).join('')}
                       </div>
                       <div style="display:flex;flex-direction:column;gap:8px">
                         <button class="btn btn-primary" data-bill="${selTbl.number}" type="button">Bill &amp; Settle</button>
                         <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                           <button class="btn btn-outline btn-sm" data-move="${selTbl.number}" type="button">Move Table</button>
                           <a class="btn btn-outline btn-sm" href="/r/${esc(slug)}/print/bill/${selTbl.number}" target="_blank">80mm Bill</a>
                         </div>
                         <a class="btn btn-ghost btn-sm" href="/r/${esc(slug)}/table/${selTbl.number}" target="_blank">Open Guest Phone QR</a>
                       </div>`
                    : selTbl.status === 'needs_cleaning'
                    ? `<p style="font-size:13.5px;color:var(--ink-muted)">Bill settled. Clear the plates and tap below when ready for new guests.</p>
                       <button class="btn btn-dark" style="width:100%;background:var(--blue-dark);color:var(--ink-strong)" data-clean="${selTbl.number}" type="button">Mark Table Clean</button>`
                    : `<p style="font-size:13.5px;color:var(--ink-muted)">This table is clean and ready for guests. Scan or open the QR menu below to test live animation!</p>
                       <a class="btn btn-primary" style="width:100%" href="/r/${esc(slug)}/table/${selTbl.number}" target="_blank">Open Guest QR (T${selTbl.number})</a>`
                }
              </aside>
            </div>`;
          })()
        : zones
            .map((zone) => {
              const zTables = data.tables.filter((t) => (t.zone || 'Main Hall') === zone);
              return `<section class="zone-block">
                <div class="zone-label">${esc(zone)} <span class="pill pill-muted" style="font-size:11px">${zTables.length}</span></div>
                <div class="floor-grid">
                  ${zTables
                    .map((t, idx) => {
                      const orders = openByTable.get(t.number) || [];
                      const total = orders.reduce((s, o) => s + o.total, 0);
                      const pending = orders.some((o) => o.payment_status === 'pending_verification');
                      const calling = waiterAlertTables.has(t.number);
                      const stateCls = `${t.status} ${calling ? 'calling' : ''}`;
                      const seatedCount = orders.length ? Math.min(t.seats, orders[0].party_size || 2) : 0;
                      const statusText = calling ? 'Waiter!' : t.status === 'bill_requested' ? 'Bill!' : t.status === 'needs_cleaning' ? 'Clean me' : t.status === 'occupied' ? timeAgo(t.opened_at || Date.now()) : 'Free';

                      return `<article class="floor-tbl stagger-in ${stateCls}" style="animation-delay:${idx * 35}ms">
                        ${calling ? `<span class="tbl-floating-badge">Call</span>` : t.status === 'bill_requested' ? `<span class="tbl-floating-badge bill">Bill</span>` : t.status === 'needs_cleaning' ? `<span class="tbl-floating-badge clean">Clean</span>` : ''}
                        <div class="tbl-stage">
                          ${calling ? `<span class="tbl-ripple"></span>` : t.status === 'bill_requested' ? `<span class="tbl-ripple gold"></span>` : ''}
                          ${chairsHtml(t.seats, seatedCount)}
                          <div class="tbl-top">
                            ${t.status === 'occupied' ? steamSvg : ''}
                            <strong>T${t.number}</strong>
                            <small>${esc(statusText)}</small>
                          </div>
                        </div>
                        <div style="text-align:center;font-size:12px;color:var(--ink-soft)">${esc(t.label)} • ${t.seats} seats</div>
                        ${
                          orders.length
                            ? `<div class="tnum" style="font-size:19px;font-weight:900">${inr(total)}${pending ? ' <span class="pill pill-cooking" style="font-size:11px">UPI?</span>' : ''}</div>
                               <div style="display:flex;gap:6px;width:100%">
                                 <button class="btn btn-primary btn-sm" style="flex:1" data-bill="${t.number}" type="button">Bill</button>
                                 <button class="btn btn-outline btn-sm" data-move="${t.number}" type="button" title="Move table">Move</button>
                                 <a class="btn btn-outline btn-sm" href="/r/${esc(slug)}/print/bill/${t.number}" target="_blank" title="80mm GST Bill">Print</a>
                               </div>`
                            : t.status === 'needs_cleaning'
                            ? `<button class="btn btn-dark btn-sm" style="width:100%;background:var(--blue-dark);color:var(--ink-strong)" data-clean="${t.number}" type="button">Mark Table Clean</button>`
                            : `<a class="btn btn-outline btn-sm" href="/r/${esc(slug)}/table/${t.number}" target="_blank" style="width:100%">Open Guest QR</a>`
                        }
                      </article>`;
                    })
                    .join('')}
                </div>
              </section>`;
            })
            .join('')
    }
  `;

  document.getElementById('mode-iso-btn').onclick = () => { floorViewMode = 'iso'; renderTables(); };
  document.getElementById('mode-grid-btn').onclick = () => { floorViewMode = 'grid'; renderTables(); };
  root.querySelectorAll('[data-iso-table]').forEach((node) => {
    node.onclick = () => {
      selectedIsoTable = Number(node.dataset.isoTable);
      renderTables();
    };
  });
  root.querySelectorAll('[data-fpage]').forEach((b) => {
    b.onclick = () => {
      floorPage = Number(b.dataset.fpage);
      renderTables();
    };
  });
  const fPrev = document.getElementById('fpage-prev');
  if (fPrev) fPrev.onclick = () => { floorPage = Math.max(1, floorPage - 1); renderTables(); };
  const fNext = document.getElementById('fpage-next');
  if (fNext) fNext.onclick = () => { floorPage = floorPage + 1; renderTables(); };

  root.querySelectorAll('[data-clean]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${b.dataset.clean}/mark-clean`, { method: 'POST' });
      toast(`Table ${b.dataset.clean} cleaned & ready for new guests!`, 'ok');
      renderTables();
    };
  });

  root.querySelectorAll('[data-ack-tbl]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/alerts/${b.dataset.ackTbl}/ack`, { method: 'PATCH' });
      toast('Waiter dispatched & guest notified!', 'ok');
      renderTables();
    };
  });
  root.querySelectorAll('[data-bill]').forEach((b) => {
    b.onclick = () => openTableBillModal(Number(b.dataset.bill));
  });
  root.querySelectorAll('[data-move]').forEach((b) => {
    b.onclick = async () => {
      const from = Number(b.dataset.move);
      const to = prompt(`Move all active orders from Table ${from} to which table number?`);
      if (!to) return;
      try {
        await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${from}/transfer`, {
          method: 'POST',
          body: { to_table: Number(to) },
        });
        toast(`Table ${from} moved to Table ${to}!`, 'ok');
        renderTables();
      } catch (e) { toast(e.message, 'err'); }
    };
  });
  const qrBtn = document.getElementById('btn-open-qrs');
  if (qrBtn) qrBtn.onclick = () => renderView('qr');
  const setBtn = document.getElementById('btn-set-tables');
  if (setBtn) {
    setBtn.onclick = async () => {
      const val = prompt('Total number of tables (1–60):', String(data.tables.length));
      if (!val) return;
      try {
        await apiFetch(`/api/r/${encodeURIComponent(slug)}/tables/count`, { method: 'PATCH', body: { count: Number(val) } });
        toast('Table count updated!', 'ok');
        renderTables();
      } catch (e) {
        toast(e.message, 'err');
      }
    };
  }
}

async function openTableBillModal(tableNum) {
  const sess = await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${tableNum}/session`);
  const r = cachedDash.restaurant;
  const cgst = Math.round(sess.summary.tax / 2);
  const sgst = sess.summary.tax - cgst;
  const allItems = sess.orders.flatMap((o) => o.items);
  document.getElementById('bill-modal-body').innerHTML = `
    <div style="text-align:center;border-bottom:1px dashed var(--border-strong);padding-bottom:10px;margin-bottom:10px">
      <strong style="font-size:18px">${esc(r.name)}</strong>
      <div style="font-size:12px;color:var(--ink-muted)">${esc(r.address)}</div>
      ${r.gstin ? `<div style="font-size:11.5px;color:var(--ink-soft)">GSTIN: ${esc(r.gstin)}</div>` : ''}
      <div style="font-size:12.5px;margin-top:4px"><strong>Table ${tableNum}</strong> • ${new Date().toLocaleString('en-IN')}</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:5px;font-size:13.5px">
      ${allItems.map((i) => `<div style="display:flex;justify-content:space-between"><span>${i.quantity}× ${esc(i.name)}</span><span class="tnum">${inr(i.price * i.quantity)}</span></div>`).join('')}
    </div>
    <div style="border-top:1px dashed var(--border-strong);margin-top:10px;padding-top:8px;font-size:13px">
      <div style="display:flex;justify-content:space-between"><span>Subtotal</span><span class="tnum">${inr(sess.summary.subtotal)}</span></div>
      ${r.gst_enabled ? `<div style="display:flex;justify-content:space-between"><span>CGST (${r.cgst_pct}%)</span><span class="tnum">${inr(cgst)}</span></div>
      <div style="display:flex;justify-content:space-between"><span>SGST (${r.sgst_pct}%)</span><span class="tnum">${inr(sgst)}</span></div>` : ''}
      <div style="display:flex;justify-content:space-between;font-size:19px;margin-top:6px;padding-top:6px;border-top:1px solid var(--border)"><strong>Total</strong><strong class="tnum">${inr(sess.summary.total)}</strong></div>
    </div>
    <div class="no-print" style="margin-top:16px">
      <div style="font-size:12.5px;font-weight:700;color:var(--ink-muted);margin-bottom:8px">Settle &amp; Close Table as:</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
        <button class="btn btn-green btn-sm" data-settle="upi" type="button">UPI Paid</button>
        <button class="btn btn-dark btn-sm" data-settle="cash" type="button">Cash Paid</button>
        <button class="btn btn-outline btn-sm" data-settle="card" type="button">Card Paid</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">
        <a class="btn btn-outline" href="/r/${esc(slug)}/print/bill/${tableNum}" target="_blank">80mm GST Bill</a>
        <button class="btn btn-outline" onclick="window.print()" type="button">Quick Print</button>
      </div>
    </div>
  `;
  document.getElementById('bill-modal').classList.add('open');
  document.querySelectorAll('[data-settle]').forEach((btn) => {
    btn.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/table/${tableNum}/confirm-payment`, {
        method: 'POST',
        body: { payment_method: btn.dataset.settle },
      });
      document.getElementById('bill-modal').classList.remove('open');
      toast(`Table ${tableNum} payment verified (${btn.dataset.settle.toUpperCase()})! Guest receipt sent.`, 'ok');
      renderTables();
    };
  });
}

// ---------- VIEW: ORDERS ----------
async function renderOrders() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders?limit=80`);
  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Orders History</h1><p>Latest ${data.orders.length} orders across all tables</p></div>
      <a class="btn btn-outline btn-sm" href="/api/r/${esc(slug)}/reports/export.csv">⬇ Export CSV</a>
    </div>
    <div class="card table-scroll" style="padding:0">
      <table class="data-table">
        <thead><tr><th>Order</th><th>Table</th><th>Dishes</th><th>Total</th><th>Status</th><th>Payment</th><th>Time</th><th>Action</th></tr></thead>
        <tbody>
          ${data.orders
            .map(
              (o) => `<tr>
                <td><strong>${esc(o.order_code)}</strong></td>
                <td>T${o.table_number}</td>
                <td style="max-width:260px;font-size:12.5px">${o.items.map((i) => `${i.quantity}× ${esc(i.name)}`).join(', ')}</td>
                <td class="tnum"><strong>${inr(o.total)}</strong></td>
                <td><span class="pill pill-${o.status === 'new' ? 'new' : o.status === 'cooking' ? 'cooking' : 'ready'}">${o.status}</span></td>
                <td><span class="pill ${o.payment_status === 'paid' ? 'pill-paid' : 'pill-unpaid'}">${o.payment_status}${o.payment_method ? ` (${o.payment_method})` : ''}</span></td>
                <td style="font-size:12px;color:var(--ink-soft)">${formatDate(o.created_at)}</td>
                <td>${o.payment_status !== 'paid' && o.status !== 'cancelled' ? `<button class="btn btn-green btn-sm" data-mark-paid="${o.id}" type="button">Pay</button> <button class="btn btn-red btn-sm" data-void="${o.id}" type="button">Void</button>` : o.status === 'cancelled' ? `<small style="color:var(--red)">${esc(o.void_reason || 'Voided')}</small>` : '—'}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  root.querySelectorAll('[data-mark-paid]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${b.dataset.markPaid}/pay`, {
        method: 'PATCH',
        body: { payment_method: 'upi', close_session: true },
      });
      toast('Order marked paid.', 'ok');
      renderOrders();
    };
  });
  root.querySelectorAll('[data-void]').forEach((b) => {
    b.onclick = async () => {
      const reason = prompt('Reason for voiding this order (recorded in Z-Report):', 'Guest cancelled before cooking');
      if (!reason) return;
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${b.dataset.void}/void`, {
        method: 'POST',
        body: { reason },
      });
      toast('Order voided & logged for audit.', 'info');
      renderOrders();
    };
  });
}

// ---------- VIEW: WAITER / COUNTER POS PUNCH SCREEN ----------
async function renderWaiterPos() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`);
  const cart = new Map();
  let selectedTbl = data.tables[0]?.number || 1;
  let partySize = 2;

  const draw = () => {
    const entries = [...cart.values()];
    const sub = entries.reduce((s, e) => s + e.item.price * e.qty, 0);
    root.innerHTML = `
      <div class="admin-head">
        <div>
          <h1>Waiter / Counter POS</h1>
          <p>For guests who prefer the paper menu: punch verbal orders straight into the Kitchen Screen!</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="select" id="pos-tbl" style="width:120px;min-height:38px">
            ${data.tables.map((t) => `<option value="${t.number}" ${t.number === selectedTbl ? 'selected' : ''}>Table ${t.number}</option>`).join('')}
          </select>
          <select class="select" id="pos-pax" style="width:110px;min-height:38px">
            ${[1,2,3,4,5,6,8].map((n) => `<option value="${n}" ${n === partySize ? 'selected' : ''}>${n} guests</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="card" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px">
          ${data.items
            .filter((i) => i.is_available && i.stock_qty > 0)
            .map(
              (i) => `<button type="button" data-pos-add="${i.id}" style="text-align:left;border:1.5px solid var(--border);background:var(--bg);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:4px">
                <div style="display:flex;justify-content:space-between;width:100%"><span class="veg-dot ${i.is_veg ? '' : 'non-veg'}"></span><strong class="tnum">${inr(i.price)}</strong></div>
                <strong style="font-size:13.5px">${esc(i.name)}</strong>
                <small style="color:var(--ink-soft)">${esc(i.station)}</small>
              </button>`
            )
            .join('')}
        </div>
        <div class="card" style="display:flex;flex-direction:column;gap:10px">
          <h3 style="margin:0">Punch Ticket: Table ${selectedTbl}</h3>
          ${
            entries.length
              ? entries
                  .map(
                    (e) => `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding:7px 0;font-size:13.5px">
                      <span><strong>${e.qty}×</strong> ${esc(e.item.name)}</span>
                      <div style="display:flex;gap:6px;align-items:center">
                        <span class="tnum">${inr(e.item.price * e.qty)}</span>
                        <button class="btn btn-outline btn-sm" style="min-height:26px;padding:0 8px" data-pos-dec="${e.item.id}" type="button">−</button>
                      </div>
                    </div>`
                  )
                  .join('')
              : '<p style="color:var(--ink-muted)">Tap dishes on the left to add them to this table order.</p>'
          }
          <div style="margin-top:auto;padding-top:12px;border-top:1px dashed var(--border-strong);display:flex;justify-content:space-between;font-size:18px">
            <strong>Subtotal</strong><strong class="tnum">${inr(sub)}</strong>
          </div>
          <button class="btn btn-primary" id="pos-send" ${entries.length ? '' : 'disabled'} type="button">Fire KOT to Kitchen</button>
        </div>
      </div>
    `;
    document.getElementById('pos-tbl').onchange = (e) => { selectedTbl = Number(e.target.value); draw(); };
    document.getElementById('pos-pax').onchange = (e) => { partySize = Number(e.target.value); };
    root.querySelectorAll('[data-pos-add]').forEach((b) => {
      b.onclick = () => {
        const it = data.items.find((x) => x.id === Number(b.dataset.posAdd));
        const cur = cart.get(it.id);
        cart.set(it.id, { item: it, qty: (cur ? cur.qty : 0) + 1 });
        draw();
      };
    });
    root.querySelectorAll('[data-pos-dec]').forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.posDec);
        const cur = cart.get(id);
        if (cur.qty <= 1) cart.delete(id); else cur.qty--;
        draw();
      };
    });
    document.getElementById('pos-send').onclick = async () => {
      const { order } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders`, {
        method: 'POST',
        body: {
          table_number: selectedTbl,
          source: 'waiter_pos',
          party_size: partySize,
          items: [...cart.values()].map((e) => ({ menu_item_id: e.item.id, quantity: e.qty })),
        },
      });
      toast(`POS KOT ${order.order_code} fired to kitchen for Table ${selectedTbl}!`, 'ok');
      cart.clear();
      draw();
    };
  };
  draw();
}

// ---------- VIEW: PROMO CODES ----------
async function renderPromos() {
  const { promos } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/promos`);
  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Promo &amp; Happy Hour Codes</h1><p>Dine-in offers shown right on the guest menu (never tied to star ratings!)</p></div>
    </div>
    <div class="grid-even">
      <div class="card">
        <h3 style="margin:0 0 12px">Active Promos</h3>
        ${promos.map((p) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">
          <div><strong>${esc(p.code)}</strong><div style="font-size:12.5px;color:var(--ink-muted)">${esc(p.label)} • Min ${inr(p.min_order)}</div></div>
          ${isOwner() ? `<button class="btn btn-red btn-sm" data-pdel="${p.id}" type="button">Delete</button>` : ''}
        </div>`).join('') || '<p style="color:var(--ink-muted)">No promos yet.</p>'}
      </div>
      ${
        isOwner()
          ? `<form class="card" id="promo-form" style="display:flex;flex-direction:column;gap:10px">
              <h3 style="margin:0">Create Promo Code</h3>
              <div class="field"><label>Code</label><input class="input" name="code" placeholder="MONSOON15" required style="text-transform:uppercase" /></div>
              <div class="field"><label>Short description</label><input class="input" name="label" placeholder="15% off hot chai & snacks" required /></div>
              <div class="form-grid">
                <div class="field"><label>Type</label><select class="select" name="type"><option value="percent">Percent (%)</option><option value="flat">Flat (₹)</option></select></div>
                <div class="field"><label>Value</label><input class="input" name="value" type="number" value="15" required /></div>
              </div>
              <div class="field"><label>Minimum Order (₹)</label><input class="input" name="min_order" type="number" value="200" /></div>
              <button class="btn btn-primary" type="submit">Add Promo</button>
            </form>`
          : ''
      }
    </div>
  `;
  const pf = document.getElementById('promo-form');
  if (pf) {
    pf.onsubmit = async (e) => {
      e.preventDefault();
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/promos`, { method: 'POST', body: Object.fromEntries(new FormData(pf).entries()) });
      toast('Promo created & live on guest menu!', 'ok');
      renderPromos();
    };
  }
  root.querySelectorAll('[data-pdel]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/promos/${b.dataset.pdel}`, { method: 'DELETE' });
      renderPromos();
    };
  });
}

// ---------- VIEW: NIGHTLY Z-REPORT / CASH DRAWER ----------
async function renderZReport() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/z-report`);
  const { stats, voided, history } = data;
  const expected = Math.round(2000 + (stats.paySplit.cash || 0));
  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Day Close &amp; Z-Report</h1><p>Reconcile cash drawer, audit voided orders &amp; send closing WhatsApp report</p></div>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><small>Total Sales</small><strong class="tnum">${inr(stats.totalSales)}</strong><span>${stats.ordersCount} orders</span></div>
      <div class="kpi-card"><small>Cash Collected</small><strong class="tnum">${inr(stats.paySplit.cash)}</strong></div>
      <div class="kpi-card"><small>UPI Collected</small><strong class="tnum">${inr(stats.paySplit.upi)}</strong></div>
      <div class="kpi-card"><small>Voided / Cancelled</small><strong class="tnum" style="color:var(--red)">${voided.length}</strong><span>Audit tracked</span></div>
    </div>
    <div class="grid-even">
      <form class="card" id="z-form" style="display:flex;flex-direction:column;gap:12px">
        <h3 style="margin:0">Cash Drawer Count</h3>
        <div class="field"><label>Opening Cash Float (₹)</label><input class="input tnum" id="z-float" type="number" value="2000" /></div>
        <div class="field"><label>Actual Cash Counted in Drawer (₹)</label><input class="input tnum" id="z-actual" type="number" value="${expected}" /></div>
        <div class="field"><label>Closing Notes</label><input class="input" id="z-notes" placeholder="All bills settled cleanly" /></div>
        <div id="z-var-box" style="padding:12px;border-radius:12px;background:var(--green-soft);color:var(--green);font-weight:800">Expected Cash: ${inr(expected)} • Variance: ₹0</div>
        ${isOwner() ? `<button class="btn btn-dark" type="submit">Close Day &amp; Send WhatsApp Z-Report</button>` : '<span class="pill pill-muted">Owner role required to close day</span>'}
      </form>
      <div class="card">
        <h3 style="margin:0 0 10px">Voided Orders Audit</h3>
        ${voided.map((v) => `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:13px"><strong>${esc(v.order_code)}</strong> (T${v.table_number}): ${inr(v.total)}<div style="color:var(--red);font-size:12px">${esc(v.void_reason || 'No reason')}</div></div>`).join('') || '<p style="color:var(--green)">No voided orders today.</p>'}
        <h3 style="margin:18px 0 8px">Previous Day Closes</h3>
        ${history.map((h) => `<div style="padding:7px 0;border-bottom:1px solid var(--border);font-size:12.5px"><strong>${esc(h.close_date)}</strong> • Sales ${inr(h.total_sales)} • Variance: <strong style="color:${h.variance === 0 ? 'var(--green)' : 'var(--red)'}">${h.variance >= 0 ? '+' : ''}${inr(h.variance)}</strong></div>`).join('') || '<p style="color:var(--ink-soft);font-size:12.5px">No closed days yet.</p>'}
      </div>
    </div>
  `;
  const recalc = () => {
    const fl = Number(document.getElementById('z-float').value) || 0;
    const act = Number(document.getElementById('z-actual').value) || 0;
    const exp = Math.round(fl + (stats.paySplit.cash || 0));
    const diff = act - exp;
    const box = document.getElementById('z-var-box');
    box.style.background = diff === 0 ? 'var(--green-soft)' : 'var(--red-soft)';
    box.style.color = diff === 0 ? 'var(--green)' : 'var(--red)';
    box.textContent = `Expected Cash: ${inr(exp)} • Variance: ${diff >= 0 ? '+' : ''}${inr(diff)}`;
  };
  document.getElementById('z-float').oninput = recalc;
  document.getElementById('z-actual').oninput = recalc;
  document.getElementById('z-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/z-report/close`, {
        method: 'POST',
        body: {
          opening_float: Number(document.getElementById('z-float').value) || 0,
          actual_cash: Number(document.getElementById('z-actual').value) || 0,
          notes: document.getElementById('z-notes').value.trim(),
        },
      });
      toast('Day closed & Z-Report sent to Owner WhatsApp!', 'ok');
      renderZReport();
    } catch (err) { toast(err.message, 'err'); }
  };
}

// ---------- VIEW: MENU & STOCK ----------
async function renderMenuManager() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`);
  cachedMenu = data;
  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Menu &amp; Stock</h1><p>One-tap Sold Out locks the dish instantly on every open guest phone</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${isOwner() ? `<button class="btn btn-outline btn-sm" id="add-cat-btn" type="button">+ Category</button><button class="btn btn-primary btn-sm" id="add-dish-btn" type="button">+ Add Dish</button>` : '<span class="pill pill-muted">Staff: toggle availability only</span>'}
      </div>
    </div>
    <div class="card" style="padding:0;overflow:hidden">
      ${data.categories
        .map((c) => {
          const items = data.items.filter((i) => i.category_id === c.id);
          return `
            <div style="background:var(--surface-warm);padding:10px 16px;font-weight:800;font-size:14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border)">
              <span>${esc(c.name)} ${c.name_hi ? `<span style="color:var(--ink-soft);font-weight:500">• ${esc(c.name_hi)}</span>` : ''}</span>
              <span style="font-size:12px;color:var(--ink-muted)">${items.length} dishes</span>
            </div>
            ${items
              .map(
                (i) => `<div class="menu-admin-row">
                  <img src="${esc(i.image_url || '/images/veg-thali.svg')}" alt="" />
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;align-items:center;gap:6px"><span class="veg-dot ${i.is_veg ? '' : 'non-veg'}"></span><strong>${esc(i.name)}</strong></div>
                    <div style="font-size:12px;color:var(--ink-muted)">${esc(i.station)} • Stock: <strong class="tnum">${i.stock_qty}</strong></div>
                  </div>
                  <div class="tnum" style="font-weight:800">${inr(i.price)}</div>
                  <label class="switch" title="Available on menu">
                    <input type="checkbox" ${i.is_available ? 'checked' : ''} data-toggle="${i.id}" />
                    <span class="slider"></span>
                  </label>
                  ${isOwner() ? `<button class="btn btn-outline btn-sm" data-edit="${i.id}" type="button">Edit</button><button class="btn btn-red btn-sm" data-del="${i.id}" type="button">Del</button>` : ''}
                </div>`
              )
              .join('')}`;
        })
        .join('')}
    </div>
  `;

  root.querySelectorAll('[data-toggle]').forEach((chk) => {
    chk.onchange = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/items/${chk.dataset.toggle}/toggle`, { method: 'POST' });
      toast('Availability updated live on all guest menus!', 'ok');
      renderMenuManager();
    };
  });
  const addCat = document.getElementById('add-cat-btn');
  if (addCat) {
    addCat.onclick = async () => {
      const name = prompt('New category name:');
      if (!name) return;
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/categories`, { method: 'POST', body: { name } });
      renderMenuManager();
    };
  }
  const addDish = document.getElementById('add-dish-btn');
  if (addDish) addDish.onclick = () => openDishModal(null);
  root.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => openDishModal(data.items.find((x) => x.id === Number(b.dataset.edit)));
  });
  root.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Delete this dish?')) return;
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/items/${b.dataset.del}`, { method: 'DELETE' });
      renderMenuManager();
    };
  });
}

function renderModifierEditor() {
  const host = document.getElementById('mod-editor-root');
  if (!host) return;
  if (!draftModifiers.length) {
    host.innerHTML = `<small style="color:var(--ink-soft)">No modifier groups yet. Click "+ Add Group" to add Size, Crust, Combo, Spice or Add-ons.</small>`;
    return;
  }
  host.innerHTML = draftModifiers
    .map(
      (g, gi) => `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;gap:6px;align-items:center">
          <input class="input" data-mg-name="${gi}" value="${esc(g.group)}" placeholder="Group (e.g. Size & Crust)" style="min-height:32px;font-size:12.5px;flex:1" />
          <select class="select" data-mg-type="${gi}" style="min-height:32px;font-size:12px;width:96px">
            <option value="single" ${g.type === 'single' ? 'selected' : ''}>Single</option>
            <option value="multi" ${g.type === 'multi' ? 'selected' : ''}>Multi</option>
          </select>
          <button class="btn btn-red btn-sm" style="min-height:30px;padding:0 8px" data-mg-del="${gi}" type="button">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:4px">
          ${(g.options || [])
            .map(
              (o, oi) => `<div style="display:flex;gap:6px;align-items:center">
                <input class="input" data-mo-lbl="${gi}:${oi}" value="${esc(o.label)}" placeholder="Option label" style="min-height:30px;font-size:12px;flex:1" />
                <input class="input tnum" data-mo-price="${gi}:${oi}" type="number" value="${Number(o.price) || 0}" placeholder="₹" style="min-height:30px;font-size:12px;width:72px" />
                <button class="btn btn-ghost btn-sm" style="min-height:26px;padding:0 6px" data-mo-del="${gi}:${oi}" type="button">✕</button>
              </div>`
            )
            .join('')}
          <button class="btn btn-outline btn-sm" style="min-height:26px;font-size:11.5px;align-self:flex-start" data-mo-add="${gi}" type="button">+ Option</button>
        </div>
      </div>`
    )
    .join('');

  host.querySelectorAll('[data-mg-name]').forEach((el) => { el.oninput = () => { draftModifiers[Number(el.dataset.mgName)].group = el.value; }; });
  host.querySelectorAll('[data-mg-type]').forEach((el) => { el.onchange = () => { draftModifiers[Number(el.dataset.mgType)].type = el.value; }; });
  host.querySelectorAll('[data-mg-del]').forEach((el) => { el.onclick = () => { draftModifiers.splice(Number(el.dataset.mgDel), 1); renderModifierEditor(); }; });
  host.querySelectorAll('[data-mo-lbl]').forEach((el) => {
    el.oninput = () => { const [gi, oi] = el.dataset.moLbl.split(':').map(Number); draftModifiers[gi].options[oi].label = el.value; };
  });
  host.querySelectorAll('[data-mo-price]').forEach((el) => {
    el.oninput = () => { const [gi, oi] = el.dataset.moPrice.split(':').map(Number); draftModifiers[gi].options[oi].price = Number(el.value) || 0; };
  });
  host.querySelectorAll('[data-mo-del]').forEach((el) => {
    el.onclick = () => { const [gi, oi] = el.dataset.moDel.split(':').map(Number); draftModifiers[gi].options.splice(oi, 1); renderModifierEditor(); };
  });
  host.querySelectorAll('[data-mo-add]').forEach((el) => {
    el.onclick = () => { draftModifiers[Number(el.dataset.moAdd)].options.push({ label: 'New Option', price: 0 }); renderModifierEditor(); };
  });
}

function openDishModal(item) {
  document.getElementById('dish-modal-title').textContent = item ? 'Edit Dish' : 'Add Dish';
  const catSel = document.getElementById('d-cat');
  catSel.innerHTML = cachedMenu.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  document.getElementById('d-id').value = item ? item.id : '';
  document.getElementById('d-name').value = item ? item.name : '';
  document.getElementById('d-name-hi').value = item ? item.name_hi : '';
  document.getElementById('d-cat').value = item ? item.category_id : cachedMenu.categories[0]?.id || '';
  document.getElementById('d-price').value = item ? item.price : '';
  document.getElementById('d-cost').value = item ? (item.cost_price || 0) : 0;
  document.getElementById('d-prep').value = item ? (item.prep_mins || 10) : 10;
  document.getElementById('d-station').value = item ? item.station : 'kitchen';
  document.getElementById('d-stock').value = item ? item.stock_qty : 30;
  document.getElementById('d-spice').value = item ? item.spice_level : 'mild';
  document.getElementById('d-veg').checked = item ? Boolean(item.is_veg) : true;
  document.getElementById('d-popular').checked = item ? Boolean(item.is_popular) : false;
  document.getElementById('d-desc').value = item ? item.description : '';
  document.getElementById('d-img').value = item ? item.image_url : '/images/veg-thali.svg';
  try {
    draftModifiers = item ? JSON.parse(JSON.stringify(item.modifiers || JSON.parse(item.modifiers_json || '[]'))) : [];
  } catch { draftModifiers = []; }
  renderModifierEditor();
  document.getElementById('dish-modal').classList.add('open');
}

// ---------- VIEW: WHATSAPP LAYER (Playbook Job #7, p.13-14) ----------
async function renderWhatsApp() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/whatsapp/logs`);
  const ownerLogs = data.logs.filter((l) => l.recipient_type === 'owner');
  const guestLogs = data.logs.filter((l) => l.recipient_type === 'guest');
  root.innerHTML = `
    <div class="admin-head">
      <div>
        <h1>WhatsApp Automation Layer</h1>
        <p>Official Meta WhatsApp Business Cloud API + Demo Simulator • ${data.waConfigured ? 'Live API Configured' : 'Demo Simulator Mode'}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-outline btn-sm" id="wa-test-btn" type="button">Send Test Alert</button>
        <button class="btn btn-green btn-sm" id="wa-close-btn" type="button">Send Closing Summary Now</button>
      </div>
    </div>

    <div class="grid-even" style="margin-bottom:18px">
      <div class="wa-phone">
        <div class="wa-phone-head">Owner Alerts (Every Order &amp; Closing)</div>
        <div class="wa-phone-body">
          ${
            ownerLogs.length
              ? ownerLogs.map((l) => `<div class="wa-bubble">${esc(l.body_text)}<div class="wa-meta"><span>${esc(l.message_type)} • ${esc(l.mode)}</span><span>${formatTime(l.created_at)}</span></div></div>`).join('')
              : '<div class="wa-bubble">No alerts yet. Place an order to see live delivery.</div>'
          }
        </div>
      </div>

      <div class="wa-phone">
        <div class="wa-phone-head">⭐ Consented Guest Messages (Post-Meal)</div>
        <div class="wa-phone-body">
          ${
            guestLogs.length
              ? guestLogs.map((l) => `<div class="wa-bubble guest">${esc(l.body_text)}<div class="wa-meta"><span>✓ Opt-in verified</span><span>${formatTime(l.created_at)}</span></div></div>`).join('')
              : '<div class="wa-bubble guest">Messages only send if a guest shared their number AND ticked consent.</div>'
          }
        </div>
      </div>
    </div>

    <div class="card" style="background:var(--surface-warm)">
      <h3 style="margin:0 0 8px">Four Rules for this Layer (Playbook p.14)</h3>
      <ul style="margin:0;padding-left:18px;font-size:13.5px;color:var(--ink-muted);display:flex;flex-direction:column;gap:5px">
        <li>Official WhatsApp Business Platform only: bulk-sender apps get numbers banned.</li>
        <li>Message a guest <strong>only</strong> if they gave their number and explicitly agreed (enforced server-side).</li>
        <li>Meta charges for most business-initiated messages. Tell the restaurant owner current rates first.</li>
        <li>Ask every guest for a review the same way: no discounts for stars.</li>
      </ul>
    </div>
  `;
  document.getElementById('wa-test-btn').onclick = async () => {
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/whatsapp/test`, { method: 'POST' });
    toast('Test alert sent!', 'ok');
    renderWhatsApp();
  };
  document.getElementById('wa-close-btn').onclick = async () => {
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/whatsapp/daily-summary`, { method: 'POST' });
    toast('Daily closing summary fired!', 'ok');
    renderWhatsApp();
  };
}

// ---------- VIEW: REVIEWS & CONSENTED GUEST CRM ----------
async function renderReviews() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/reviews`);
  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Reviews &amp; Consented Guests</h1><p>Data belongs to the restaurant. Only opted-in guests can receive WhatsApp follow-ups.</p></div>
      <a class="btn btn-outline btn-sm" href="/api/r/${esc(slug)}/reviews/export.csv">⬇ Export Consented CSV</a>
    </div>
    <div class="card table-scroll" style="padding:0">
      <table class="data-table">
        <thead><tr><th>Rating</th><th>Guest</th><th>Table</th><th>Feedback</th><th>WA Consent</th><th>Action</th></tr></thead>
        <tbody>
          ${data.reviews
            .map(
              (r) => `<tr>
                <td style="color:var(--amber);font-size:15px">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</td>
                <td><strong>${esc(r.guest_name || 'Guest')}</strong><div style="font-size:12px;color:var(--ink-soft)">${esc(r.guest_phone || '—')}</div></td>
                <td>T${r.table_number || '—'}</td>
                <td style="max-width:300px">${esc(r.comment || '—')}<div style="font-size:11.5px;color:var(--brand)">${esc(r.tags)}</div></td>
                <td>${r.whatsapp_consent ? '<span class="pill pill-live">✓ Opted In</span>' : '<span class="pill pill-muted">No consent</span>'}</td>
                <td>${r.whatsapp_consent ? `<button class="btn btn-outline btn-sm" data-send-rev="${r.id}" type="button">Send Review WA</button>` : '<span style="font-size:12px;color:var(--ink-soft)">Blocked</span>'}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  root.querySelectorAll('[data-send-rev]').forEach((b) => {
    b.onclick = async () => {
      try {
        await apiFetch(`/api/r/${encodeURIComponent(slug)}/whatsapp/review-request`, {
          method: 'POST',
          body: { review_id: Number(b.dataset.sendRev) },
        });
        toast('Review link queued on WhatsApp!', 'ok');
      } catch (e) {
        toast(e.message, 'err');
      }
    };
  });
}

// ---------- VIEW: ONE-PAGE MONTHLY REPORT (Step 10, p.22) ----------
async function renderMonthlyReport() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/reports/monthly`);
  root.innerHTML = `
    <div class="admin-head no-print">
      <div><h1>One-Page Monthly Report</h1><p>Send this to the owner every month as part of your care plan (Step 10)</p></div>
      <div style="display:flex;gap:8px">
        <a class="btn btn-outline btn-sm" href="/api/r/${esc(slug)}/reports/export.csv">⬇ Orders CSV</a>
        <button class="btn btn-primary btn-sm" onclick="window.print()" type="button">Print / Save PDF</button>
      </div>
    </div>
    <div class="report-sheet">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--brand);padding-bottom:14px;margin-bottom:18px">
        <div>
          <span class="pill pill-new">Monthly Care Report</span>
          <h2 style="margin:6px 0 2px;font-size:28px">${esc(data.restaurant.name)}</h2>
          <div style="color:var(--ink-muted);font-size:14px">${esc(data.monthLabel)}</div>
        </div>
        <div style="text-align:right;font-size:13px;color:var(--ink-muted)">
          <strong>Total Sales</strong>
          <div class="tnum" style="font-size:30px;font-weight:900;color:var(--ink)">${inr(data.stats.totalSales)}</div>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr)">
        <div class="kpi-card"><small>Orders this month</small><strong class="tnum">${data.stats.ordersCount}</strong></div>
        <div class="kpi-card"><small>Avg Order Value</small><strong class="tnum">${inr(data.stats.avgOrderValue)}</strong></div>
        <div class="kpi-card"><small>Guest Rating</small><strong class="tnum">${data.reviewSummary.avgRating || '—'} ★</strong></div>
        <div class="kpi-card"><small>Busiest Hour</small><strong class="tnum">${data.busiestHours[0] ? `${data.busiestHours[0].hour}:00` : '—'}</strong></div>
      </div>

      <div class="grid-even" style="margin-top:16px">
        <div>
          <h3>Top Five Dishes</h3>
          ${data.stats.topDishes.map((d, i) => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border)"><span>${i + 1}. ${esc(d.name)}</span><strong class="tnum">${d.qty} • ${inr(d.revenue)}</strong></div>`).join('')}
        </div>
        <div>
          <h3>What We Maintained &amp; Fixed</h3>
          ${data.careLogs.map((c) => `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:13.5px"><span class="pill pill-muted" style="font-size:11px">${esc(c.category)}</span> ${esc(c.summary)}</div>`).join('')}
          ${
            isOwner()
              ? `<div class="no-print" style="display:flex;gap:8px;margin-top:10px">
                  <input class="input" id="care-input" placeholder="Add fix / backup / menu update…" style="min-height:36px" />
                  <button class="btn btn-dark btn-sm" id="care-add-btn" type="button">Add</button>
                </div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
  const addCare = document.getElementById('care-add-btn');
  if (addCare) {
    addCare.onclick = async () => {
      const summary = document.getElementById('care-input').value.trim();
      if (!summary) return;
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/care-logs`, { method: 'POST', body: { category: 'fix', summary } });
      renderMonthlyReport();
    };
  }
}

// ---------- VIEW: SETTINGS, WHITE-LABEL, MULTI-RESTAURANT & OPS ----------
async function renderSettings() {
  if (!isOwner()) {
    root.innerHTML = `<div class="card"><h3>Owner Access Required</h3><p>Sign in with the Owner account to edit branding, payments, WhatsApp API keys, and backups.</p></div>`;
    return;
  }
  const [dash, info, team] = await Promise.all([
    apiFetch(`/api/r/${encodeURIComponent(slug)}/dashboard`),
    apiFetch('/api/info'),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/users`),
  ]);
  const r = dash.restaurant;
  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Settings, White-Label &amp; Security</h1><p>Customize the brand for any restaurant you pitch to</p></div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-outline btn-sm" id="new-rest-btn" type="button">+ New Restaurant Brand</button>
        <button class="btn btn-red btn-sm" id="reset-demo-btn" type="button">Reset Demo Data</button>
      </div>
    </div>

    <form id="settings-form" class="card" style="display:flex;flex-direction:column;gap:16px;margin-bottom:18px">
      <h3 style="margin:0">White-Label Brand &amp; GST</h3>
      <div class="form-grid">
        <div class="field"><label>Restaurant Name</label><input class="input" name="name" value="${esc(r.name)}" /></div>
        <div class="field"><label>Brand Accent Color</label><input class="input" name="brand_color" type="color" value="${esc(r.brand_color)}" style="height:42px;padding:4px" /></div>
        <div class="field"><label>Tagline</label><input class="input" name="tagline" value="${esc(r.tagline)}" /></div>
        <div class="field"><label>Address</label><input class="input" name="address" value="${esc(r.address)}" /></div>
        <div class="field"><label>GSTIN</label><input class="input" name="gstin" value="${esc(r.gstin)}" /></div>
        <div class="field"><label>Closing Time (Auto WhatsApp Summary)</label><input class="input" name="closing_time" type="time" value="${esc(r.closing_time)}" /></div>
        <div class="field"><label>CGST %</label><input class="input" name="cgst_pct" type="number" step="0.5" value="${r.cgst_pct}" /></div>
        <div class="field"><label>SGST %</label><input class="input" name="sgst_pct" type="number" step="0.5" value="${r.sgst_pct}" /></div>
      </div>

      <h3 style="margin:4px 0 0">Payments (Direct to Restaurant's Account)</h3>
      <div class="form-grid">
        <div class="field"><label>Restaurant UPI ID</label><input class="input" name="upi_id" value="${esc(r.upi_id)}" placeholder="yourcafe@upi" /></div>
        <div class="field"><label>UPI Payee Name</label><input class="input" name="upi_name" value="${esc(r.upi_name)}" /></div>
        <div class="field"><label>Online Gateway Provider (Optional)</label><select class="select" name="payment_online_provider"><option value="razorpay" ${r.payment_online_provider === 'razorpay' ? 'selected' : ''}>Razorpay</option><option value="stripe" ${r.payment_online_provider === 'stripe' ? 'selected' : ''}>Stripe</option><option value="phonepe" ${r.payment_online_provider === 'phonepe' ? 'selected' : ''}>PhonePe PG</option></select></div>
        <div class="field"><label>Gateway Public Key ID (Optional)</label><input class="input" name="payment_online_key_id" value="${esc(r.payment_online_key_id)}" placeholder="rzp_live_..." /></div>
        <div class="field"><label>Razorpay Key Secret (server-side only)</label><input class="input" name="payment_online_key_secret" type="password" placeholder="${r.razorpay_configured ? '•••••••• (saved)' : 'Paste secret for live Razorpay'}" /></div>
        <div class="field"><label>Razorpay Webhook Secret (HMAC verify)</label><input class="input" name="payment_webhook_secret" type="password" placeholder="Optional webhook secret" /></div>
      </div>
      <div style="display:flex;gap:18px;flex-wrap:wrap;font-size:13.5px">
        <label><input type="checkbox" name="gst_enabled" ${r.gst_enabled ? 'checked' : ''} /> Enable GST on bill</label>
        <label><input type="checkbox" name="payment_upi_enabled" ${r.payment_upi_enabled ? 'checked' : ''} /> Show UPI QR at table</label>
        <label><input type="checkbox" name="payment_counter_enabled" ${r.payment_counter_enabled ? 'checked' : ''} /> Allow Pay at Counter</label>
        <label><input type="checkbox" name="payment_online_enabled" ${r.payment_online_enabled ? 'checked' : ''} /> Online Gateway Badge</label>
        <label><input type="checkbox" name="table_pin_enabled" ${r.table_pin_enabled ? 'checked' : ''} /> Anti-prank Table PIN Guard</label>
      </div>

      <h3 style="margin:4px 0 0">WhatsApp Business Cloud API &amp; Webhooks</h3>
      <div class="form-grid">
        <div class="field"><label>Owner Alert WhatsApp Phone</label><input class="input" name="wa_owner_phone" value="${esc(r.wa_owner_phone)}" /></div>
        <div class="field"><label>Meta Phone Number ID</label><input class="input" name="wa_phone_number_id" value="${esc(r.wa_phone_number_id)}" placeholder="Leave blank for Demo Simulator" /></div>
        <div class="field"><label>Meta Access Token (server-side only)</label><input class="input" name="wa_access_token" type="password" placeholder="${r.wa_configured ? '•••••••• (saved)' : 'Paste permanent token for live send'}" /></div>
        <div class="field"><label>Outbound Webhook URL (n8n / Billing)</label><input class="input" name="webhook_url" value="${esc(r.webhook_url)}" placeholder="https://..." /></div>
      </div>
      <label style="font-size:13.5px"><input type="checkbox" name="wa_enabled" ${r.wa_enabled ? 'checked' : ''} /> Enable live Meta WhatsApp API calls (otherwise stays in safe Demo Simulator)</label>

      <div class="form-grid">
        <div class="field"><label>Paper Menu Note</label><input class="input" name="wifi_note" value="${esc(r.wifi_note)}" /></div>
        <div class="field"><label>Offline Fallback Note</label><input class="input" name="offline_note" value="${esc(r.offline_note)}" /></div>
      </div>

      <div class="field" style="max-width:360px">
        <label>Current Owner Password (required only when changing UPI ID or API secrets)</label>
        <input class="input" name="current_password" type="password" autocomplete="current-password" placeholder="Enter password to confirm sensitive changes" />
      </div>

      <button class="btn btn-primary" type="submit" style="align-self:flex-start">Save All Settings</button>
    </form>

    <div class="grid-even" style="margin-top:16px">
      <div class="card">
        <h3 style="margin:0 0 8px">Team &amp; Staff Logins</h3>
        <div style="margin-bottom:10px;font-size:12.5px;display:flex;flex-direction:column;gap:6px">
          ${team.users
            .map(
              (u) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 9px;background:var(--bg);border-radius:10px;border:1px solid var(--border)">
                <div><strong>${esc(u.name)}</strong> <span class="pill pill-muted" style="font-size:11px">${u.role}</span><div style="font-size:11px;color:var(--ink-soft)">${esc(u.email)}</div></div>
                ${u.id !== currentUser.id ? `<button class="btn btn-red btn-sm" style="min-height:26px;padding:0 8px" data-udel="${u.id}" type="button">Remove</button>` : '<small style="color:var(--green)">You</small>'}
              </div>`
            )
            .join('')}
        </div>
        <form id="add-user-form" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <input class="input" name="name" placeholder="Staff name" required style="min-height:36px" />
          <select class="select" name="role" style="min-height:36px"><option value="staff">Staff / Cashier</option><option value="owner">Owner / Manager</option></select>
          <input class="input" name="email" type="email" placeholder="email@restaurant.com" required style="min-height:36px" />
          <input class="input" name="password" type="password" minlength="8" placeholder="Password (8+)" required style="min-height:36px" />
          <button class="btn btn-dark btn-sm" type="submit" style="grid-column:1/-1">+ Add Staff Member</button>
        </form>
      </div>
      <div class="card">
        <h3 style="margin:0 0 8px">Anti-Prank Table PIN</h3>
        <p style="margin:0 0 10px;font-size:13px;color:var(--ink-muted)">When Table PIN Guard is enabled above, guests enter today’s 4-digit PIN when placing QR orders: stops remote prank orders completely.</p>
        <div style="display:flex;align-items:center;gap:12px">
          <div class="tnum" style="font-size:32px;font-weight:900;letter-spacing:0.18em;padding:8px 18px;border-radius:14px;background:var(--brand-soft);color:var(--brand-ink);border:1px solid var(--brand-border)" id="pin-display">${esc(team.tablePin)}</div>
          <button class="btn btn-outline btn-sm" id="rotate-pin-btn" type="button">Rotate PIN</button>
        </div>
        <div style="margin-top:10px;font-size:12px;color:var(--ink-soft)">Status: <strong>${team.tablePinEnabled ? 'Active on all QR orders' : 'Off (open QR ordering)'}</strong></div>
      </div>
    </div>

    <div class="grid-even" style="margin-top:16px">
      <div class="card">
        <h3 style="margin:0 0 10px">Change Password (Step 2 Security)</h3>
        <form id="pw-form" style="display:flex;flex-direction:column;gap:10px">
          <div class="field"><label>Current Password</label><input class="input" id="pw-cur" type="password" required /></div>
          <div class="field"><label>New Password (8+ chars)</label><input class="input" id="pw-new" type="password" minlength="8" required /></div>
          <button class="btn btn-dark btn-sm" type="submit" style="align-self:flex-start">Update Password</button>
        </form>
      </div>
      <div class="card">
        <h3 style="margin:0 0 10px">Database Backups (SQLite)</h3>
        <p style="margin:0 0 10px;font-size:13px;color:var(--ink-muted)">Snapshot your live orders, menu, and guest reviews safely.</p>
        <button class="btn btn-green btn-sm" id="backup-btn" type="button">Create Backup Now</button>
        <div style="margin-top:12px;font-size:12.5px;display:flex;flex-direction:column;gap:6px">
          ${info.backups.slice(0, 4).map((b) => `<div style="display:flex;justify-content:space-between"><span>${esc(b.fileName)}</span><a style="color:var(--brand);font-weight:700" href="/api/backup/download/${encodeURIComponent(b.fileName)}">Download</a></div>`).join('') || '<span style="color:var(--ink-soft)">No backups yet.</span>'}
        </div>
      </div>
    </div>
  `;

  document.getElementById('settings-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    body.gst_enabled = fd.has('gst_enabled');
    body.payment_upi_enabled = fd.has('payment_upi_enabled');
    body.payment_counter_enabled = fd.has('payment_counter_enabled');
    body.payment_online_enabled = fd.has('payment_online_enabled');
    body.table_pin_enabled = fd.has('table_pin_enabled');
    body.wa_enabled = fd.has('wa_enabled');
    if (!body.current_password) delete body.current_password;
    try {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/settings`, { method: 'PATCH', body });
      toast('Settings saved.', 'ok');
      await loadRestaurantSwitcher();
      renderSettings();
    } catch (err) {
      toast(err.message || 'Could not save settings. Please check your input.', 'err');
    }
  };

  document.getElementById('pw-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: document.getElementById('pw-cur').value, newPassword: document.getElementById('pw-new').value },
      });
      toast('Password updated.', 'ok');
      document.getElementById('default-pw-warn').style.display = 'none';
      e.target.reset();
    } catch (err) {
      toast(err.message, 'err');
    }
  };

  document.getElementById('backup-btn').onclick = async () => {
    const b = await apiFetch(`/api/r/${encodeURIComponent(slug)}/backup`, { method: 'POST' });
    toast(`Backup created: ${b.fileName}`, 'ok');
    renderSettings();
  };

  document.getElementById('add-user-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/users`, {
        method: 'POST',
        body: Object.fromEntries(new FormData(e.target).entries()),
      });
      toast('Staff account created!', 'ok');
      renderSettings();
    } catch (err) { toast(err.message, 'err'); }
  };

  root.querySelectorAll('[data-udel]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Remove this staff login?')) return;
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/users/${b.dataset.udel}`, { method: 'DELETE' });
      renderSettings();
    };
  });

  document.getElementById('rotate-pin-btn').onclick = async () => {
    const res = await apiFetch(`/api/r/${encodeURIComponent(slug)}/tables/rotate-pin`, { method: 'POST' });
    document.getElementById('pin-display').textContent = res.table_pin;
    toast(`New Table PIN: ${res.table_pin}`, 'ok');
  };

  document.getElementById('new-rest-btn').onclick = async () => {
    const name = prompt('New restaurant name (for multi-tenant demo):');
    if (!name) return;
    try {
      const { restaurant } = await apiFetch('/api/restaurants', { method: 'POST', body: { name } });
      slug = restaurant.slug;
      await loadRestaurantSwitcher();
      toast(`Created "${restaurant.name}"! Open /r/${restaurant.slug}/table/1`, 'ok');
      renderSettings();
    } catch (err) {
      toast(err.message, 'err');
    }
  };

  document.getElementById('reset-demo-btn').onclick = async () => {
    if (!confirm('Reset demo orders, reviews, and menu back to fresh Kesari Cafe seed data?')) return;
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/reset-demo`, { method: 'POST' });
    toast('Demo data reset cleanly!', 'ok');
    renderOverview();
  };
}

// ---------- Wire Static Event Listeners ----------
const LOGIN_HINTS = {
  'kesari-cafe': { title: 'Kesari Cafe Admin', dot: 'K', owner: 'owner@kesaricafe.demo', ownerPw: 'kesari123', staff: 'kitchen@kesaricafe.demo' },
  'ember-and-bun': { title: 'Ember & Bun Admin', dot: 'E', owner: 'owner@emberandbun.demo', ownerPw: 'ember123', staff: 'kitchen@emberandbun.demo' },
  'nizams-biryani': { title: "Nizam's Biryani Admin", dot: 'N', owner: 'owner@nizamsbiryani.demo', ownerPw: 'nizam123', staff: 'kitchen@nizamsbiryani.demo' },
};
const activeHint = LOGIN_HINTS[slug];
if (activeHint) {
  document.getElementById('login-title').textContent = activeHint.title;
  document.getElementById('login-dot').textContent = activeHint.dot;
  document.getElementById('login-email').value = activeHint.owner;
  document.getElementById('hint-owner-email').textContent = activeHint.owner;
  document.getElementById('hint-owner-pass').textContent = activeHint.ownerPw;
  document.getElementById('hint-staff-email').textContent = activeHint.staff;
  document.getElementById('fill-owner').onclick = () => {
    document.getElementById('login-email').value = activeHint.owner;
    document.getElementById('login-pass').value = activeHint.ownerPw;
  };
  document.getElementById('fill-staff').onclick = () => {
    document.getElementById('login-email').value = activeHint.staff;
    document.getElementById('login-pass').value = 'staff123';
  };
} else {
  // Real restaurant: never show demo credentials, hints, or demo hub links
  document.getElementById('login-title').textContent = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) + ' Login';
  document.getElementById('login-dot').textContent = slug.slice(0, 1).toUpperCase();
  document.getElementById('login-email').value = '';
  document.getElementById('demo-creds-box')?.remove();
  document.getElementById('back-to-demo-hub')?.remove();
}

document.getElementById('login-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: document.getElementById('login-email').value, password: document.getElementById('login-pass').value },
    });
    currentUser = data.user;
    showApp();
  } catch (err) {
    toast(err.message, 'err');
  }
};

document.getElementById('logout-btn').onclick = async () => {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  currentUser = null;
  document.getElementById('app-view').style.display = 'none';
  const dock = document.getElementById('mobile-dock');
  if (dock) dock.style.display = 'none';
  document.getElementById('login-view').style.display = 'grid';
};

document.querySelectorAll('.sb-nav[data-view]').forEach((b) => {
  b.onclick = () => renderView(b.dataset.view);
});
document.querySelectorAll('.dock-btn[data-dock]').forEach((b) => {
  b.onclick = () => renderView(b.dataset.dock);
});
const dockMore = document.getElementById('dock-more-btn');
if (dockMore) dockMore.onclick = () => document.getElementById('mobile-more-modal').classList.add('open');
const closeMore = document.getElementById('close-more-modal');
if (closeMore) closeMore.onclick = () => document.getElementById('mobile-more-modal').classList.remove('open');
document.querySelectorAll('[data-more]').forEach((b) => {
  b.onclick = () => {
    document.getElementById('mobile-more-modal').classList.remove('open');
    renderView(b.dataset.more);
  };
});
const mobLogout = document.getElementById('mobile-logout-btn');
if (mobLogout) mobLogout.onclick = () => document.getElementById('logout-btn').click();
document.getElementById('jump-sec-btn').onclick = () => renderView('settings');
document.getElementById('close-dish-modal').onclick = () => document.getElementById('dish-modal').classList.remove('open');
document.getElementById('close-bill-modal').onclick = () => document.getElementById('bill-modal').classList.remove('open');

document.getElementById('d-file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const { url } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/upload`, {
        method: 'POST',
        body: { dataUrl: reader.result },
      });
      document.getElementById('d-img').value = url;
      toast('Photo uploaded!', 'ok');
    } catch (err) {
      toast(err.message, 'err');
    }
  };
  reader.readAsDataURL(file);
};

document.getElementById('dish-form').onsubmit = async (e) => {
  e.preventDefault();
  const id = document.getElementById('d-id').value;
  const cleanMods = draftModifiers
    .filter((g) => g.group && g.group.trim() && (g.options || []).length > 0)
    .map((g) => ({
      group: g.group.trim(),
      type: g.type === 'multi' ? 'multi' : 'single',
      required: false,
      options: g.options.filter((o) => o.label && o.label.trim()).map((o) => ({ label: o.label.trim(), price: Number(o.price) || 0 })),
    }));
  const body = {
    name: document.getElementById('d-name').value.trim(),
    name_hi: document.getElementById('d-name-hi').value.trim(),
    category_id: Number(document.getElementById('d-cat').value),
    price: Number(document.getElementById('d-price').value),
    cost_price: Number(document.getElementById('d-cost').value) || 0,
    prep_mins: Number(document.getElementById('d-prep').value) || 10,
    station: document.getElementById('d-station').value,
    stock_qty: Number(document.getElementById('d-stock').value),
    spice_level: document.getElementById('d-spice').value,
    is_veg: document.getElementById('d-veg').checked,
    is_popular: document.getElementById('d-popular').checked,
    description: document.getElementById('d-desc').value.trim(),
    image_url: document.getElementById('d-img').value.trim(),
    modifiers: cleanMods,
  };
  if (id) {
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/items/${id}`, { method: 'PATCH', body });
    toast('Dish & modifiers updated!', 'ok');
  } else {
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/items`, { method: 'POST', body });
    toast('Dish added!', 'ok');
  }
  document.getElementById('dish-modal').classList.remove('open');
  renderMenuManager();
};

const addModBtn = document.getElementById('add-mod-group-btn');
if (addModBtn) {
  addModBtn.onclick = () => {
    draftModifiers.push({ group: 'Size', type: 'single', required: false, options: [{ label: 'Regular', price: 0 }, { label: 'Large', price: 60 }] });
    renderModifierEditor();
  };
}

// Dark mode toggle persisted in localStorage
const adminThemeBtn = document.getElementById('admin-theme-btn');
const syncThemeUi = () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (adminThemeBtn) adminThemeBtn.textContent = dark ? 'Light Mode' : 'Dark Mode';
};
if (localStorage.getItem('ui_theme') === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
syncThemeUi();
if (adminThemeBtn) {
  adminThemeBtn.onclick = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
    localStorage.setItem('ui_theme', dark ? 'light' : 'dark');
    syncThemeUi();
  };
}

checkAuth();
