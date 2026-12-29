import { apiFetch, applyBrandColor, connectEvents, esc, getSlugFromPath, playChime } from '/js/api.js';
import { mountRestNav } from '/js/rest-nav.js?v=12';

let slug = getSlugFromPath();
mountRestNav({ active: 'display' });
let soundOn = true;
let knownReady = new Set();
let firstLoad = true;
let disconnectSSE = null;

function updateClock() {
  const d = new Date();
  document.getElementById('tv-clock').textContent = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
}
setInterval(updateClock, 1000);
updateClock();

const MODE_LABEL = { dine_in: 'DINE-IN', takeaway: 'TAKEAWAY', delivery: 'DELIVERY' };

function renderBoard(data) {
  const r = data.restaurant;
  applyBrandColor(r.brand_color);
  document.getElementById('tv-brand-name').textContent = r.name;
  document.getElementById('tv-dot').textContent = r.name.charAt(0).toUpperCase();
  document.title = `${r.name} — Live Pickup Display`;

  const prep = data.preparing || [];
  const ready = data.ready || [];
  document.getElementById('tv-prep-count').textContent = prep.length;
  document.getElementById('tv-ready-count').textContent = ready.length;

  const prepEl = document.getElementById('tv-prep-grid');
  prepEl.innerHTML = prep.length
    ? prep
        .map(
          (o) => `
      <div class="tv-ticket prep">
        <div class="tv-code">${esc(o.order_code)}</div>
        <div class="tv-meta">
          <span>${o.order_mode === 'dine_in' ? `Table ${o.table_number}` : esc(o.guest_name || `Token #${o.table_number}`)}</span>
          <span class="tv-mode">${MODE_LABEL[o.order_mode] || 'DINE-IN'}</span>
        </div>
        <div style="margin-top:8px;font-size:11.5px;color:${o.status === 'cooking' ? '#FCD34D' : '#94A3B8'};font-weight:700">
          ${o.status === 'cooking' ? '🔥 On the stove / oven' : '🕒 Queued in kitchen'}
        </div>
      </div>`
        )
        .join('')
    : `<div class="tv-empty">All caught up — no orders preparing right now.</div>`;

  let newReadyArrived = false;
  const currentReady = new Set();
  const readyEl = document.getElementById('tv-ready-grid');
  readyEl.innerHTML = ready.length
    ? ready
        .map((o) => {
          currentReady.add(o.id);
          const isNew = !firstLoad && !knownReady.has(o.id);
          if (isNew) newReadyArrived = true;
          return `
      <div class="tv-ticket ready ${isNew ? 'flash' : ''}">
        <div class="tv-code">${esc(o.order_code)}</div>
        <div class="tv-meta" style="color:#D1FAE5">
          <span>${o.order_mode === 'dine_in' ? `Table ${o.table_number}` : esc(o.guest_name || `Token #${o.table_number}`)}</span>
          <span class="tv-mode">${MODE_LABEL[o.order_mode] || 'READY'}</span>
        </div>
        <div style="margin-top:8px;font-size:12px;color:#ECFDF5;font-weight:800">
          ${o.order_mode === 'dine_in' ? '🛎 Serving to table' : '✨ Collect at counter'}
        </div>
      </div>`;
        })
        .join('')
    : `<div class="tv-empty">Orders ready for pickup will appear here with a chime.</div>`;

  if (newReadyArrived && soundOn) playChime('order');
  knownReady = currentReady;
  firstLoad = false;
}

async function refresh() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/display`);
  renderBoard(data);
}

function bindSSE() {
  if (disconnectSSE) disconnectSSE();
  const es = connectEvents(
    slug,
    {
      order_created: () => refresh(),
      order_updated: () => refresh(),
      order_modified: () => refresh(),
      display_updated: () => refresh(),
    },
    (ok) => {
      const el = document.getElementById('tv-live');
      el.classList.toggle('off', !ok);
      el.innerHTML = `<span class="live-dot"></span> ${ok ? 'Live TV' : 'Reconnecting'}`;
    }
  );
  disconnectSSE = () => es.close();
}

async function init() {
  const { restaurants } = await apiFetch('/api/restaurants');
  const sel = document.getElementById('tv-brand-select');
  sel.innerHTML = restaurants.map((r) => `<option value="${esc(r.slug)}" ${r.slug === slug ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  sel.onchange = () => {
    slug = sel.value;
    firstLoad = true;
    knownReady.clear();
    history.replaceState({}, '', `/r/${encodeURIComponent(slug)}/display`);
    refresh();
    bindSSE();
  };
  await refresh();
  bindSSE();
  setInterval(refresh, 15_000);
}

document.getElementById('tv-sound-btn').onclick = (e) => {
  soundOn = !soundOn;
  e.target.textContent = soundOn ? '🔔 Sound On' : '🔕 Muted';
  if (soundOn) playChime('order');
};
document.getElementById('tv-fs-btn').onclick = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
};

init();
