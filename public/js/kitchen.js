import {
  apiFetch,
  applyBrandColor,
  connectEvents,
  esc,
  getSlugFromPath,
  playChime,
  timeAgo,
  toast,
} from '/js/api.js';
import { mountRestNav } from '/js/rest-nav.js?v=33';

const slug = getSlugFromPath();
mountRestNav({ active: 'kitchen' });
const state = {
  station: 'all',
  sound: true,
  orders: [],
  recentServed: [],
  alerts: [],
};

function updateClock() {
  document.getElementById('kds-clock').textContent = new Date().toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

async function loadKitchen() {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/kitchen`);
  applyBrandColor(data.restaurant.brand_color);
  document.getElementById('kds-name').textContent = `${data.restaurant.name} • Kitchen`;
  state.orders = data.orders;
  state.recentServed = data.recentServed || [];
  state.alerts = data.alerts || [];
  renderAlerts();
  renderTickets();
  renderRecall();
}

function renderAlerts() {
  const strip = document.getElementById('alert-strip');
  if (!state.alerts.length) {
    strip.innerHTML = '';
    return;
  }
  strip.innerHTML = state.alerts
    .map(
      (a) => `
      <div class="kds-alert ${a.alert_type === 'bill' ? 'bill' : ''}">
        <div>
          <strong>${a.alert_type === 'bill' ? 'Bill Requested' : 'Waiter Called'}: Table ${a.table_number}</strong>
          <div style="font-size:13px;opacity:0.9">${esc(a.reason)} • ${timeAgo(a.created_at)}</div>
        </div>
        <button class="btn btn-dark btn-sm" data-ack="${a.id}" type="button">Acknowledge</button>
      </div>`
    )
    .join('');

  strip.querySelectorAll('[data-ack]').forEach((btn) => {
    btn.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/alerts/${btn.dataset.ack}/ack`, { method: 'PATCH' });
      loadKitchen();
    };
  });
}

function renderTickets() {
  const grid = document.getElementById('kds-grid');
  const filtered = state.orders
    .map((o) => {
      const items = state.station === 'all' ? o.items : o.items.filter((i) => i.station === state.station);
      return { ...o, visibleItems: items };
    })
    .filter((o) => o.visibleItems.length > 0);

  const newC = filtered.filter((o) => o.status === 'new').length;
  const cookC = filtered.filter((o) => o.status === 'cooking').length;
  const readyC = filtered.filter((o) => o.status === 'ready').length;
  document.getElementById('kds-counts').textContent = `${filtered.length} active (${newC} new, ${cookC} cooking, ${readyC} ready)`;

  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:80px 20px;color:var(--ink-soft)"><div style="font-size:48px;margin-bottom:8px"></div><h2 style="margin:0;color:var(--ink)">Kitchen is all caught up</h2><p>New QR orders will appear here instantly with a chime.</p></div>`;
    return;
  }

  const updatedFlashIds = state.updatedFlashIds || (state.updatedFlashIds = new Set());
  grid.innerHTML = filtered
    .map((o, idx) => {
      const ageMin = Math.floor((Date.now() - o.created_at) / 60_000);
      const lateClass = ageMin >= 12 ? 'late' : ageMin >= 8 ? 'warn' : '';
      const isFlash = updatedFlashIds.has(o.id);
      const winMs = (o.edit_window_sec || 120) * 1000;
      const editableUntil = o.editable_until || (o.created_at + winMs);
      const msLeft = editableUntil - Date.now();
      const cookLocked = o.source !== 'waiter_pos' && o.status === 'new' && msLeft > 0;
      const fmtLock = (ms) => {
        const s = Math.max(0, Math.ceil(ms / 1000));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      };
      const pill =
        cookLocked
          ? '<span class="pill pill-cooking" data-lock-pill="' + o.id + '">⏳ Edit Window</span>'
          : o.status === 'new'
          ? '<span class="pill pill-new">New</span>'
          : o.status === 'cooking'
          ? '<span class="pill pill-cooking">Cooking</span>'
          : '<span class="pill pill-ready">Ready</span>';
      const nextBtn =
        o.status === 'new'
          ? cookLocked
            ? `<button class="btn btn-primary btn-cook-locked" data-status="${o.id}:cooking" data-cook-lock="${o.id}" data-until="${editableUntil}" disabled title="Locked until guest's 120s edit window ends" type="button">Wait <span class="tnum">${fmtLock(msLeft)}</span></button>`
            : `<button class="btn btn-primary" data-status="${o.id}:cooking" type="button">Start Cooking</button>`
          : o.status === 'cooking'
          ? `<button class="btn btn-green" data-status="${o.id}:ready" type="button">Mark Ready</button>`
          : `<button class="btn btn-dark" data-status="${o.id}:served" type="button">Mark Served</button>`;

      return `
        <article class="ticket stagger-in ${o.status} ${ageMin >= 12 && o.status !== 'ready' ? 'late' : ''} ${isFlash ? 'ticket-updated-flash' : ''}" style="animation-delay:${idx * 35}ms">
          <div class="ticket-head">
            <div>
              <h2>Table ${o.table_number} ${o.round_num > 1 ? `<span class="pill pill-new" style="font-size:11px;padding:2px 7px;vertical-align:middle">ROUND ${o.round_num}</span>` : ''}</h2>
              <small>${esc(o.order_code)} • ${o.source === 'waiter_pos' ? 'POS' : 'QR'}${o.modified_at ? ` • <strong style="color:#FDBA74">UPDATED</strong>` : ''}${o.guest_name ? ` • ${esc(o.guest_name)}` : ''}${o.delivery_address ? ` • ${esc(o.delivery_address)}` : ''}</small>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px">
              <span class="timer-badge tnum ${lateClass}">${timeAgo(o.created_at)}</span>
              ${pill}
            </div>
          </div>
          ${
            o.dietary_tags || o.serve_pref || o.is_parcel
              ? `<div class="ticket-meta-flags">
                  ${o.dietary_tags ? o.dietary_tags.split(',').map((t) => `<span class="${/allergy|jain/i.test(t) ? 'flag-allergy' : 'flag-pref'}">${esc(t)}</span>`).join('') : ''}
                  ${o.serve_pref ? `<span class="flag-pref">${esc(o.serve_pref)}</span>` : ''}
                  ${o.order_mode === 'delivery' ? `<span class="flag-allergy" style="background:var(--violet);color:var(--ink-strong)">DELIVERY</span>` : o.order_mode === 'takeaway' || o.is_parcel ? `<span class="flag-allergy" style="background:var(--blue-dark);color:var(--ink-strong)">TAKEAWAY</span>` : ''}
                </div>`
              : ''
          }
          <div class="ticket-items">
            ${o.visibleItems
              .map(
                (it) => `
              <div class="t-item ${it.is_ready ? 'done' : ''}" data-tick="${it.id}" title="Tap to mark dish ready">
                <span class="t-check">${it.is_ready ? '✓' : ''}</span>
                <span class="t-qty tnum">${it.quantity}</span>
                <div>
                  <div>${esc(it.name)}</div>
                  ${it.modifiers_text ? `<span class="t-note" style="background:rgba(245,158,11,0.2);color:#FCD34D">» ${esc(it.modifiers_text)}</span>` : ''}
                  ${it.note ? `<span class="t-note">${esc(it.note)}</span>` : ''}
                </div>
                <span class="t-station">${esc(it.station)}</span>
              </div>`
              )
              .join('')}
          </div>
          ${cookLocked ? `<div class="lock-hold-bar" data-lock-bar="${o.id}">Guest can still edit/cancel for <strong class="tnum">${fmtLock(msLeft)}</strong>: cooking unlocks automatically</div>` : ''}
          ${o.notes ? `<div class="ticket-order-note">Note: ${esc(o.notes)}</div>` : ''}
          <div class="ticket-foot">
            <a class="btn btn-outline btn-sm" style="flex:0 0 auto;min-height:42px" href="/r/${esc(slug)}/print/kot/${o.id}" target="_blank" title="Print 80mm KOT">KOT</a>
            ${nextBtn}
          </div>
        </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-tick]').forEach((row) => {
    row.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/order-items/${row.dataset.tick}/toggle`, { method: 'PATCH' });
      loadKitchen();
    };
  });

  grid.querySelectorAll('[data-status]').forEach((btn) => {
    btn.onclick = async () => {
      const [id, status] = btn.dataset.status.split(':');
      try {
        const resp = await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${id}/status`, {
          method: 'PATCH',
          body: { status },
        });
        if (status === 'ready') {
          toast('Order marked READY: TV Board & WhatsApp log updated!', 'ok');
          if (resp.waReadyUrl) {
            const strip = document.getElementById('alert-strip');
            const banner = document.createElement('div');
            banner.className = 'kds-alert bill';
            banner.style.animation = 'none';
            banner.innerHTML = `<div><strong>WhatsApp Ready Notification</strong><div style="font-size:12px">Tap to send "Order Ready" directly to guest via WhatsApp</div></div><a class="btn btn-green btn-sm" href="${esc(resp.waReadyUrl)}" target="_blank">Send on WhatsApp</a>`;
            strip.prepend(banner);
            setTimeout(() => banner.remove(), 14000);
          }
        }
        loadKitchen();
      } catch (e) {
        toast(e.message, 'err');
      }
    };
  });
}

function renderRecall() {
  const bar = document.getElementById('recall-bar');
  const list = document.getElementById('recall-list');
  if (!state.recentServed.length) {
    bar.style.display = 'none';
    return;
  }
  bar.style.display = '';
  list.innerHTML = state.recentServed
    .map(
      (o) => `
      <div class="recall-chip">
        <span><strong>Table ${o.table_number}</strong> • ${esc(o.order_code)} (${o.items.length} items)</span>
        <button class="btn btn-outline btn-sm" style="min-height:28px;font-size:11.5px;background:transparent;color:var(--ink-strong);border-color:#475569" data-recall="${o.id}" type="button">Recall</button>
      </div>`
    )
    .join('');
  list.querySelectorAll('[data-recall]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/orders/${b.dataset.recall}/status`, {
        method: 'PATCH',
        body: { status: 'ready' },
      });
      toast('Ticket recalled to Ready.', 'info');
      loadKitchen();
    };
  });
}

document.querySelectorAll('#station-tabs .st-tab').forEach((btn) => {
  btn.onclick = () => {
    state.station = btn.dataset.st;
    document.querySelectorAll('#station-tabs .st-tab').forEach((b) => b.classList.toggle('active', b === btn));
    renderTickets();
  };
});

document.getElementById('sound-btn').onclick = () => {
  state.sound = !state.sound;
  document.getElementById('sound-btn').textContent = state.sound ? 'Sound On' : 'Muted';
  if (state.sound) playChime('order');
};

connectEvents(
  slug,
  {
    order_created: (o) => {
      if (state.sound) playChime('order');
      toast(`New order: Table ${o.table_number} (${o.order_code})`, 'ok');
      loadKitchen();
    },
    order_modified: (o) => {
      if (state.sound) playChime('alert');
      if (!state.updatedFlashIds) state.updatedFlashIds = new Set();
      state.updatedFlashIds.add(o.id);
      setTimeout(() => state.updatedFlashIds.delete(o.id), 4500);
      toast(`UPDATED: Table ${o.table_number} (${o.order_code}) modified by guest!`, 'err');
      loadKitchen();
    },
    order_updated: () => loadKitchen(),
    alert_created: (a) => {
      if (state.sound) playChime('alert');
      toast(`${a.alert_type === 'bill' ? 'Bill requested' : 'Waiter called'}: Table ${a.table_number}`, 'err');
      loadKitchen();
    },
    alert_resolved: () => loadKitchen(),
    tables_updated: () => loadKitchen(),
  },
  (online) => {
    const el = document.getElementById('kds-live');
    el.classList.toggle('off', !online);
    el.innerHTML = `<span class="live-dot"></span> ${online ? 'Live' : 'Reconnecting'}`;
    const alarm = document.getElementById('offline-alarm');
    if (alarm) alarm.classList.toggle('show', !online);
  }
);

updateClock();
setInterval(updateClock, 15_000);
setInterval(renderTickets, 30_000);

// Live 1-second countdown ticker: unlocks Start Cooking button automatically the exact second 120s ends!
setInterval(() => {
  const btns = document.querySelectorAll('[data-cook-lock]');
  if (!btns.length) return;
  const now = Date.now();
  btns.forEach((btn) => {
    const oid = btn.dataset.cookLock;
    const until = Number(btn.dataset.until);
    const left = until - now;
    if (left <= 0) {
      btn.disabled = false;
      btn.removeAttribute('data-cook-lock');
      btn.classList.remove('btn-cook-locked');
      btn.classList.add('btn-unlock-pop');
      btn.textContent = 'Start Cooking';
      const bar = document.querySelector(`[data-lock-bar="${oid}"]`);
      if (bar) bar.remove();
      const pill = document.querySelector(`[data-lock-pill="${oid}"]`);
      if (pill) {
        pill.className = 'pill pill-new';
        pill.textContent = 'New';
      }
      if (state.sound) playChime('order');
      toast(`Order #${oid} locked in: ready to start cooking!`, 'ok');
    } else {
      const s = Math.ceil(left / 1000);
      const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const num = btn.querySelector('span');
      if (num) num.textContent = txt;
      const barNum = document.querySelector(`[data-lock-bar="${oid}"] strong`);
      if (barNum) barNum.textContent = txt;
    }
  });
}, 1000);

loadKitchen().catch((e) => toast(e.message, 'err'));
