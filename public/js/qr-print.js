import { apiFetch, applyBrandColor, connectEvents, esc, getRouteBase, getSlugFromPath, inr, playChime, toast } from '/js/api.js';
import { mountRestNav } from '/js/rest-nav.js?v=26';

const slug = getSlugFromPath();
const routeBase = getRouteBase();
mountRestNav({ active: 'qr' });

let rest = { name: 'Kesari Cafe', brand_color: '#F26B1D', slug, wifi_note: 'Paper menu is always available.' };
let liveTables = [];
const recentlyScanned = new Set();

function isLocalhostHost(h) {
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h);
}

function tableStatusMeta(t) {
  if (!t) return { cls: 'qr-live-free', label: '🟢 Free · Ready to scan' };
  if (t.waiterCalling) return { cls: 'qr-live-alert', label: '🔔 Waiter Calling!' };
  if (t.payPending) return { cls: 'qr-live-alert', label: `💳 Verify UPI · ${inr(t.activeTotal)}` };
  if (t.billRequested) return { cls: 'qr-live-bill', label: `🧾 Bill Requested · ${inr(t.activeTotal)}` };
  if (t.activeOrders > 0 || t.status === 'occupied') return { cls: 'qr-live-occupied', label: `🔥 Dining · ${inr(t.activeTotal)}` };
  if (t.status === 'needs_cleaning' || t.needs_cleaning) return { cls: 'qr-live-clean', label: '✨ Needs Cleaning' };
  return { cls: 'qr-live-free', label: '🟢 Free · Ready to scan' };
}

function renderSheet() {
  const base = document.getElementById('base-url-input').value.trim().replace(/\/$/, '');
  const count = Math.min(40, Math.max(1, Number(document.getElementById('tables-count-input').value || 8)));
  const layout = document.getElementById('layout-select').value;
  const grid = document.getElementById('qr-grid');
  grid.classList.toggle('small-test', layout === 'small-test');

  const byNum = Object.fromEntries(liveTables.map((t) => [t.number, t]));

  // Dedicated Counter / Takeaway QR Card first!
  const takeawayUrl = `${base}${routeBase}?mode=takeaway`;
  let html = `
    <article class="qr-tent">
      <div class="qr-tent-head" style="background:#111111;color:#FFFFFF">
        <h3>${esc(rest.name)}</h3>
        <span>Counter · Takeaway &amp; Delivery</span>
      </div>
      <div class="qr-tent-body">
        <div class="qr-tent-tbl" style="background:var(--brand);color:#091310;border-color:transparent">TAKEAWAY QR</div>
        <div class="qr-tent-img"><img src="/api/qr?size=300&data=${encodeURIComponent(takeawayUrl)}" alt="Counter Takeaway QR" /></div>
        <div class="qr-live-badge qr-live-free no-print">🛍 Opens Takeaway Mode</div>
        <div class="qr-link-line no-print">${esc(takeawayUrl)}</div>
        <div class="no-print" style="display:flex;gap:6px;justify-content:center">
          <a class="btn btn-dark btn-sm" style="min-height:32px;font-size:12px" href="${esc(takeawayUrl)}" target="_blank">Open ↗</a>
          <button class="btn btn-outline btn-sm" style="min-height:32px;font-size:12px" data-copy-qr="${esc(takeawayUrl)}" type="button">Copy</button>
        </div>
        <div class="qr-tent-foot">Scan to order pickup · Live token on TV board</div>
      </div>
    </article>`;

  for (let i = 1; i <= count; i++) {
    const t = byNum[i];
    const url = `${base}${routeBase}/table/${i}`;
    const imgSrc = `/api/qr?size=300&data=${encodeURIComponent(url)}`;
    const st = tableStatusMeta(t);
    const scanned = recentlyScanned.has(i);
    html += `
      <article class="qr-tent ${scanned ? 'just-scanned' : ''}" id="qr-card-${i}">
        ${scanned ? `<span class="qr-scan-toast no-print">📱 Just Scanned!</span>` : ''}
        <div class="qr-tent-head">
          <h3>${esc(rest.name)}</h3>
          <span>Scan to view menu &amp; order</span>
        </div>
        <div class="qr-tent-body">
          <div class="qr-tent-tbl">TABLE ${i}${t?.seats ? ` · ${t.seats} seats` : ''}</div>
          <div><span class="qr-live-badge ${st.cls} no-print">${esc(st.label)}</span></div>
          <div class="qr-tent-img"><img src="${imgSrc}" alt="QR Code Table ${i}" /></div>
          <div style="font-size:12px;font-weight:700">No app download needed</div>
          <div class="qr-link-line no-print">${esc(url)}</div>
          <div class="no-print" style="display:flex;gap:6px;justify-content:center">
            <a class="btn btn-dark btn-sm" style="min-height:32px;font-size:12px" href="${esc(url)}" target="_blank">Open Table ${i} ↗</a>
            <button class="btn btn-outline btn-sm" style="min-height:32px;font-size:12px" data-copy-qr="${esc(url)}" type="button">Copy</button>
          </div>
          <div class="qr-tent-foot">${esc(rest.wifi_note || 'Paper menu is always available.')}</div>
        </div>
      </article>`;
  }
  grid.innerHTML = html;

  grid.querySelectorAll('[data-copy-qr]').forEach((b) => {
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copyQr);
        toast('Table QR link copied!', 'ok');
      } catch {
        prompt('Copy link:', b.dataset.copyQr);
      }
    };
  });
}

async function refreshLive() {
  try {
    const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/qr-live`);
    rest = data.restaurant;
    liveTables = data.tables || [];
    applyBrandColor(rest.brand_color);
    document.title = `${rest.name} — Live Table QR Scanners`;
    renderSheet();
  } catch {}
}

async function init() {
  const grid = document.getElementById('qr-grid');
  try {
    const [info, live] = await Promise.all([
      apiFetch('/api/info').catch(() => ({})),
      apiFetch(`/api/r/${encodeURIComponent(slug)}/qr-live`),
    ]);
    rest = live.restaurant || rest;
    liveTables = live.tables || [];
    applyBrandColor(rest.brand_color);
    document.title = `${rest.name} — Live Table QR Scanners`;

    // Always prefer real public origin (HTTPS Render URL) over internal container IP!
    const smartBase = isLocalhostHost(window.location.host)
      ? info.primaryBaseUrl || window.location.origin
      : window.location.origin;
    document.getElementById('base-url-input').value = smartBase;
    document.getElementById('tables-count-input').value = liveTables.length || 8;
    renderSheet();
  } catch (err) {
    if (grid) {
      grid.innerHTML = `<div style="padding:28px;border:1px solid var(--border);border-radius:18px;background:var(--surface);text-align:center">
        <strong style="display:block;font-size:16px;margin-bottom:6px">Could not load QR codes</strong>
        <p style="margin:0 0 14px;color:var(--ink-muted);font-size:13.5px">${esc(err?.message || 'Please check your connection and try again.')}</p>
        <button class="btn btn-primary" type="button" onclick="location.reload()">↻ Retry</button>
      </div>`;
    }
    return;
  }

  connectEvents(
    slug,
    {
      table_scanned: (ev) => {
        const tn = Number(ev.tableNumber);
        if (!tn) return;
        recentlyScanned.add(tn);
        playChime('order');
        toast(`📱 Table ${tn} QR just scanned live!`, 'ok');
        renderSheet();
        setTimeout(() => {
          recentlyScanned.delete(tn);
          renderSheet();
        }, 6500);
      },
      order_created: refreshLive,
      order_updated: refreshLive,
      payment_pending: refreshLive,
      payment_confirmed: refreshLive,
      alert_created: refreshLive,
      alert_resolved: refreshLive,
      tables_updated: refreshLive,
    },
    (ok) => {
      const el = document.getElementById('qr-live-dot');
      el.classList.toggle('off', !ok);
      el.innerHTML = `<span class="live-dot"></span> ${ok ? 'Live Sync' : 'Reconnecting'}`;
    }
  );
}

document.getElementById('regen-btn').onclick = renderSheet;
document.getElementById('layout-select').onchange = renderSheet;
init();
