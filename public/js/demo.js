import {
  apiFetch,
  applyBrandColor,
  connectEvents,
  esc,
  formatTime,
  getSlugFromPath,
  inr,
  playChime,
  timeAgo,
  toast,
} from '/js/api.js';
import { shootPacket } from '/js/motion.js';

function fireDemoTrail(label = 'Order') {
  const panes = document.querySelectorAll('.demo-pane');
  if (panes.length < 4) return;
  shootPacket(panes[0], panes[1], label, 0);
  shootPacket(panes[1], panes[2], '₹ Sync', 420);
  shootPacket(panes[2], panes[3], 'WhatsApp', 820);
}

const urlSlug = new URLSearchParams(window.location.search).get('slug');
let slug = urlSlug || getSlugFromPath();
let menuItems = [];
let sseRef = null;

function bindDemoSSE() {
  if (sseRef) sseRef.close();
  sseRef = connectEvents(
    slug,
    {
      order_created: (o) => {
        playChime('order');
        fireDemoTrail(o.order_code || 'Order');
        refreshLive();
      },
      order_modified: () => {
        playChime('alert');
        fireDemoTrail('UPDATED');
        refreshLive();
      },
      order_updated: () => refreshLive(),
      whatsapp: () => refreshLive(),
      tables_updated: () => refreshLive(),
    },
    (ok) => {
      const el = document.getElementById('demo-live');
      el.classList.toggle('off', !ok);
      el.innerHTML = `<span class="live-dot"></span> ${ok ? 'Live Sync' : 'Reconnecting'}`;
    }
  );
}

async function initBrandSelector() {
  try {
    const { restaurants } = await apiFetch('/api/restaurants');
    const sel = document.getElementById('demo-brand-select');
    if (!sel) return;
    sel.innerHTML = restaurants.map((r) => `<option value="${esc(r.slug)}" ${r.slug === slug ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
    sel.onchange = () => {
      slug = sel.value;
      const tvLink = document.getElementById('demo-tv-link');
      if (tvLink) tvLink.href = `/r/${encodeURIComponent(slug)}/display`;
      loadAll();
      bindDemoSSE();
    };
    const tvLink = document.getElementById('demo-tv-link');
    if (tvLink) tvLink.href = `/r/${encodeURIComponent(slug)}/display`;
  } catch {}
}

async function loadAll() {
  const [menu, kds, snap] = await Promise.all([
    apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/kitchen`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/live-snapshot`),
  ]);
  menuItems = menu.items;
  applyBrandColor(menu.restaurant.brand_color);
  document.getElementById('wa-head-name').textContent = `${menu.restaurant.name} alerts`;
  document.getElementById('demo-guest-frame').src = `/r/${encodeURIComponent(slug)}/table/7`;

  renderKDS(kds.orders);
  renderDash(snap.stats);
  renderWA(snap.waLogs);
}

async function refreshLive() {
  const [kds, snap] = await Promise.all([
    apiFetch(`/api/r/${encodeURIComponent(slug)}/kitchen`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/live-snapshot`),
  ]);
  renderKDS(kds.orders);
  renderDash(snap.stats);
  renderWA(snap.waLogs);
}

function renderKDS(orders) {
  const el = document.getElementById('demo-kds-body');
  if (!orders.length) {
    el.innerHTML = `<div style="color:var(--ink-soft);text-align:center;padding:30px">No active kitchen tickets.</div>`;
    return;
  }
  el.innerHTML = orders
    .slice(0, 6)
    .map(
      (o) => `
      <div style="background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:14px;padding:12px;border-left:5px solid ${o.status === 'new' ? 'var(--brand)' : o.status === 'cooking' ? 'var(--amber)' : 'var(--green)'}">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>Table ${o.table_number}</strong>
          <small style="color:var(--ink-soft)">${timeAgo(o.created_at)}</small>
        </div>
        <div style="font-size:13px;margin:6px 0">${o.items.map((i) => `${i.quantity} ${esc(i.name)}${i.modifiers_text ? `<br><small style="color:#FDBA74">» ${esc(i.modifiers_text)}</small>` : ''}`).join('<br/>')}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">
          <span class="pill pill-${o.status === 'new' ? 'new' : o.status === 'cooking' ? 'cooking' : 'ready'}">${o.status}</span>
          ${
            o.status === 'new'
              ? `<button class="btn btn-primary btn-sm" style="min-height:28px;font-size:11.5px" data-step="${o.id}:cooking" type="button">Cook</button>`
              : o.status === 'cooking'
              ? `<button class="btn btn-green btn-sm" style="min-height:28px;font-size:11.5px" data-step="${o.id}:ready" type="button">Ready</button>`
              : `<button class="btn btn-dark btn-sm" style="min-height:28px;font-size:11.5px" data-step="${o.id}:served" type="button">Serve</button>`
          }
        </div>
      </div>`
    )
    .join('');

  el.querySelectorAll('[data-step]').forEach((b) => {
    b.onclick = async () => {
      const [id, status] = b.dataset.step.split(':');
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${id}/status`, { method: 'PATCH', body: { status } });
      refreshLive();
    };
  });
}

function renderDash(stats) {
  const el = document.getElementById('demo-dash-body');
  const slice = stats.hourly.slice(10, 22);
  const max = Math.max(1, ...slice.map((h) => h.sales));
  el.innerHTML = `
    <div style="background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:16px;padding:16px">
      <small style="color:var(--ink-soft);font-weight:700">Today</small>
      <div class="tnum" style="font-size:32px;font-weight:900;letter-spacing:-0.03em;margin:2px 0">${inr(stats.totalSales)}</div>
      <div style="font-size:13px;color:var(--ink-muted)">${stats.ordersCount} orders • ${stats.openTables} tables open</div>
      <div style="display:flex;align-items:flex-end;gap:4px;height:110px;margin-top:16px">
        ${slice
          .map((h) => {
            const pct = Math.max(6, Math.round((h.sales / max) * 100));
            const peak = h.sales === max && max > 1;
            return `<div style="flex:1;height:${pct}%;border-radius:5px 5px 2px 2px;background:${peak ? 'var(--brand)' : 'color-mix(in srgb, var(--brand) 42%, #1C3B31)'}"></div>`;
          })
          .join('')}
      </div>
    </div>
    <div style="background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:16px;padding:14px">
      <strong style="font-size:13px">Top Dishes Today</strong>
      ${stats.topDishes
        .slice(0, 4)
        .map((d) => `<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:6px 0;border-bottom:1px solid var(--border)"><span>${esc(d.name)}</span><strong class="tnum">${d.qty} sold</strong></div>`)
        .join('')}
    </div>
    <a class="btn btn-outline btn-sm" style="background:transparent;color:var(--ink-strong);border-color:var(--navy-border)" href="/kesari-cafe/dashboard">Open Full Dashboard</a>
  `;
}

function renderWA(logs) {
  const el = document.getElementById('demo-wa-body');
  if (!logs.length) {
    el.innerHTML = `<div class="wa-bubble">Waiting for the first order alert…</div>`;
    return;
  }
  el.innerHTML = logs
    .slice()
    .reverse()
    .map(
      (l) => `<div class="wa-bubble ${l.recipient_type === 'guest' ? 'guest' : ''}">${esc(l.body_text)}<div class="wa-meta"><span>${l.message_type}</span><span>${formatTime(l.created_at)}</span></div></div>`
    )
    .join('');
  el.scrollTop = el.scrollHeight;
}

document.getElementById('sim-order-btn').onclick = async () => {
  const avail = menuItems.filter((i) => i.is_available);
  const pick = [];
  if (avail[0]) pick.push({ menu_item_id: avail[0].id, quantity: 2, note: 'Live demo order' });
  if (avail[1]) pick.push({ menu_item_id: avail[1].id, quantity: 1 });
  if (!pick.length) return toast('No available dishes right now.', 'err');
  try {
    const { order } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders`, {
      method: 'POST',
      body: { table_number: 7, items: pick, guest_name: 'Live Demo Guest' },
    });
    playChime('order');
    fireDemoTrail(order.order_code);
    toast(`Demo order ${order.order_code} launched across all 4 screens!`, 'ok');
    refreshLive();
  } catch (e) {
    toast(e.message, 'err');
  }
};

document.getElementById('sim-close-btn').onclick = async () => {
  await apiFetch(`/api/r/${encodeURIComponent(slug)}/whatsapp/daily-summary`, { method: 'POST' });
  playChime('order');
  toast('Closing day summary delivered to Owner WhatsApp!', 'ok');
  refreshLive();
};

document.getElementById('sim-rush-btn').onclick = async () => {
  try {
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/demo/rush`, { method: 'POST' });
    playChime('alert');
    fireDemoTrail('RUSH ×3');
    toast('Rush Hour! Rockets flying across all 4 screens!', 'ok');
    refreshLive();
  } catch (e) { toast(e.message, 'err'); }
};

document.getElementById('pitch-rebrand-btn').onclick = async () => {
  const name = document.getElementById('pitch-name').value.trim();
  const brand_color = document.getElementById('pitch-color').value;
  if (!name) return toast('Type a restaurant name first!', 'err');
  const { restaurant } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/demo/rebrand`, {
    method: 'POST',
    body: { name, brand_color },
  });
  applyBrandColor(restaurant.brand_color);
  document.getElementById('wa-head-name').textContent = `${restaurant.name} alerts`;
  document.getElementById('demo-guest-frame').src = `/r/${encodeURIComponent(slug)}/table/7?t=${Date.now()}`;
  toast(`Live-rebranded everything to "${restaurant.name}"!`, 'ok');
};

document.getElementById('pitch-reset-name').onclick = async () => {
  const { restaurant } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/demo/rebrand`, {
    method: 'POST',
    body: { name: 'Kesari Cafe', brand_color: '#F26B1D', upi_id: 'kesaricafe@upi' },
  });
  document.getElementById('pitch-name').value = '';
  document.getElementById('pitch-color').value = '#F26B1D';
  applyBrandColor(restaurant.brand_color);
  document.getElementById('wa-head-name').textContent = `${restaurant.name} alerts`;
  document.getElementById('demo-guest-frame').src = `/r/${encodeURIComponent(slug)}/table/7?t=${Date.now()}`;
  toast('Reset back to Kesari Cafe.', 'info');
};

// Mobile 4-Screen Tab Switcher
document.querySelectorAll('#demo-mobile-tabs .dmt-btn').forEach((btn) => {
  btn.onclick = () => {
    const idx = Number(btn.dataset.dpane);
    document.querySelectorAll('#demo-mobile-tabs .dmt-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('#demo-grid .demo-pane').forEach((p, i) => p.classList.toggle('m-active', i === idx));
  };
});
const firstPane = document.querySelector('#demo-grid .demo-pane');
if (firstPane) firstPane.classList.add('m-active');

initBrandSelector();
bindDemoSSE();
loadAll().catch((e) => toast(e.message, 'err'));
