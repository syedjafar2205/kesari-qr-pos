// v2.0 Enterprise Restaurant OS Modules for Admin Dashboard
import { apiFetch, esc, formatDate, formatTime, inr, timeAgo, toast } from '/js/api.js';

const PALETTE = ['#F26B1D', '#E11D48', '#2563EB', '#10B981', '#D97706', '#8B5CF6', '#0EA5E9'];

// ---------- 1. ANALYTICS PRO ----------
export async function renderAnalyticsPro(root, slug) {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/analytics/pro`);
  const { categoryMix, orderModes, dailyTrend, heatmap, menuMatrix, pnl, loyaltyTotal } = data;

  // Build SVG Donut
  const catTotal = Math.max(1, categoryMix.reduce((s, c) => s + Number(c.revenue), 0));
  let offset = 0;
  const R = 64, C = 2 * Math.PI * R;
  const donutSlices = categoryMix
    .map((c, idx) => {
      const frac = Number(c.revenue) / catTotal;
      const len = frac * C;
      const stroke = PALETTE[idx % PALETTE.length];
      const svg = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${stroke}" stroke-width="26" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 90 90)" style="transition:stroke-dasharray 600ms ease" />`;
      offset += len;
      return svg;
    })
    .join('');

  // Peak hour heatmap max
  const hmMax = Math.max(1, ...heatmap.flatMap((d) => d.hours));
  const maxTrend = Math.max(1, ...dailyTrend.flatMap((d) => [d.sales, d.expenses]));

  root.innerHTML = `
    <div class="admin-head">
      <div>
        <h1>Analytics Pro &amp; Menu Engineering</h1>
        <p>30-day revenue mix, 7-day sales vs expenses, peak hour heatmap &amp; profit matrix</p>
      </div>
      <span class="pill pill-live">🎁 ${loyaltyTotal.members} Loyalty Members (${loyaltyTotal.totalPoints} pts)</span>
    </div>

    <div class="pnl-strip">
      <div class="pnl-box"><small>30-Day Revenue</small><strong class="tnum">${inr(pnl.totalSales)}</strong></div>
      <div class="pnl-box"><small>Est. Food Cost</small><strong class="tnum" style="color:var(--amber)">${inr(pnl.estFoodCost)}</strong></div>
      <div class="pnl-box"><small>Logged Expenses</small><strong class="tnum" style="color:var(--red)">${inr(pnl.expenses)}</strong></div>
      <div class="pnl-box"><small>Net Profit (${pnl.marginPct}%)</small><strong class="tnum" style="color:${pnl.netProfit >= 0 ? 'var(--green)' : 'var(--red)'}">${inr(pnl.netProfit)}</strong></div>
    </div>

    <div class="pro-grid" style="margin-bottom:16px">
      <div class="card">
        <h3 style="margin:0 0 12px">Category Revenue Mix (30d)</h3>
        <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">
          <svg width="180" height="180" viewBox="0 0 180 180">
            ${donutSlices}
            <circle r="44" cx="90" cy="90" fill="var(--surface)" />
            <text x="90" y="88" text-anchor="middle" font-size="11" fill="var(--ink-soft)" font-weight="700">TOTAL</text>
            <text x="90" y="106" text-anchor="middle" font-size="15" fill="var(--ink)" font-weight="900">${inr(catTotal)}</text>
          </svg>
          <div style="flex:1;min-width:150px;display:flex;flex-direction:column;gap:7px;font-size:13px">
            ${categoryMix
              .map(
                (c, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${PALETTE[i % PALETTE.length]};margin-right:6px"></i>${esc(c.category)}</span>
                  <strong class="tnum">${Math.round((c.revenue / catTotal) * 100)}%</strong>
                </div>`
              )
              .join('') || '<span style="color:var(--ink-soft)">No sales yet.</span>'}
          </div>
        </div>
        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);display:flex;gap:8px;flex-wrap:wrap">
          ${orderModes.map((m) => `<span class="pill pill-muted">${m.mode.toUpperCase()}: ${m.count} (${inr(m.revenue)})</span>`).join('')}
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 12px">7-Day Revenue vs Expenses</h3>
        <div style="display:flex;align-items:flex-end;gap:10px;height:185px;padding-top:12px">
          ${dailyTrend
            .map((d) => {
              const sPct = Math.max(4, Math.round((d.sales / maxTrend) * 100));
              const ePct = Math.max(d.expenses ? 4 : 0, Math.round((d.expenses / maxTrend) * 100));
              return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:4px" title="${esc(d.label)} — Sales ${inr(d.sales)}, Exp ${inr(d.expenses)}">
                <div style="display:flex;align-items:flex-end;gap:3px;height:100%;width:100%;justify-content:center">
                  <div style="width:45%;height:${sPct}%;background:var(--brand);border-radius:6px 6px 2px 2px"></div>
                  <div style="width:45%;height:${ePct}%;background:var(--red);opacity:.8;border-radius:6px 6px 2px 2px"></div>
                </div>
                <span style="font-size:10px;color:var(--ink-soft);font-weight:700">${esc(d.label.split(' ')[0])}</span>
              </div>`;
            })
            .join('')}
        </div>
        <div style="display:flex;gap:14px;font-size:12px;color:var(--ink-muted);margin-top:8px">
          <span><i style="display:inline-block;width:9px;height:9px;background:var(--brand);border-radius:2px;margin-right:4px"></i>Revenue</span>
          <span><i style="display:inline-block;width:9px;height:9px;background:var(--red);border-radius:2px;margin-right:4px"></i>Expenses</span>
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <h3 style="margin:0 0 10px">Peak Hour Heatmap (10 AM – 9 PM)</h3>
      <div class="table-scroll">
        <div class="heatmap-grid" style="min-width:540px">
          <span></span>
          ${Array.from({ length: 12 }, (_, i) => {
            const hr = 10 + i;
            return `<span style="text-align:center;color:var(--ink-soft);font-weight:700">${hr > 12 ? `${hr - 12}p` : hr === 12 ? '12p' : `${hr}a`}</span>`;
          }).join('')}
          ${heatmap
            .map(
              (row) => `<strong style="font-size:11px;color:var(--ink-muted)">${row.day}</strong>${row.hours
                .map((v) => {
                  const alpha = v === 0 ? 0 : Math.min(0.95, 0.2 + (v / hmMax) * 0.78);
                  return `<div class="hm-cell" style="${v ? `background:color-mix(in srgb, var(--brand) ${Math.round(alpha * 100)}%, var(--surface-muted))` : ''}" title="${row.day}: ${v} orders">${v || ''}</div>`;
                })
                .join('')}`
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="card table-scroll" style="padding:0">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border)">
        <h3 style="margin:0">Menu Engineering Matrix (Profitability vs Popularity)</h3>
        <small style="color:var(--ink-soft)">⭐ Star (High Profit + High Sales) • 🐴 Plowhorse (Low Profit + High Sales) • 🧩 Puzzle (High Profit + Low Sales) • 🐕 Dog (Low Both)</small>
      </div>
      <table class="data-table">
        <thead><tr><th>Dish</th><th>Sell Price</th><th>Food Cost</th><th>Profit/Plate</th><th>Qty Sold</th><th>Revenue</th><th>Category</th></tr></thead>
        <tbody>
          ${menuMatrix
            .map(
              (d) => `<tr>
                <td><strong>${esc(d.name)}</strong></td>
                <td class="tnum">${inr(d.price)}</td>
                <td class="tnum">${inr(d.cost_price)}</td>
                <td class="tnum" style="color:var(--green);font-weight:800">${inr(d.margin)}</td>
                <td class="tnum">${d.qty_sold}</td>
                <td class="tnum"><strong>${inr(d.revenue)}</strong></td>
                <td><span class="matrix-badge matrix-${d.quadrant}">${d.quadrant === 'Star' ? '⭐' : d.quadrant === 'Plowhorse' ? '🐴' : d.quadrant === 'Puzzle' ? '🧩' : '🐕'} ${d.quadrant}</span></td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ---------- 2. INVENTORY & NET P&L ----------
export async function renderInventoryPnL(root, slug, isOwner) {
  const [invData, expData, proData] = await Promise.all([
    apiFetch(`/api/r/${encodeURIComponent(slug)}/inventory`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/expenses`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/analytics/pro`),
  ]);
  const { materials } = invData;
  const { expenses } = expData;
  const { pnl } = proData;

  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Raw Materials, Expenses &amp; Net P&amp;L</h1><p>Track kitchen ingredients, daily bills &amp; real restaurant profit</p></div>
    </div>

    <div class="pnl-strip">
      <div class="pnl-box"><small>Sales (30d)</small><strong class="tnum">${inr(pnl.totalSales)}</strong></div>
      <div class="pnl-box"><small>− Food Cost</small><strong class="tnum" style="color:var(--amber)">${inr(pnl.estFoodCost)}</strong></div>
      <div class="pnl-box"><small>− Expenses</small><strong class="tnum" style="color:var(--red)">${inr(pnl.expenses)}</strong></div>
      <div class="pnl-box"><small>= Net Profit</small><strong class="tnum" style="color:${pnl.netProfit >= 0 ? 'var(--green)' : 'var(--red)'}">${inr(pnl.netProfit)}</strong></div>
    </div>

    <div class="pro-grid">
      <div class="card">
        <h3 style="margin:0 0 12px">Raw Material Stock (${materials.filter((m) => m.qty <= m.reorder_level).length} Low)</h3>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
          ${materials
            .map((m) => {
              const low = m.qty <= m.reorder_level;
              return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:${low ? 'var(--red-soft)' : 'var(--surface-warm)'};border:1px solid ${low ? '#FCA5A5' : 'var(--border)'}">
                <div>
                  <strong>${esc(m.name)}</strong> ${low ? '<span class="pill pill-alert" style="font-size:10px;padding:2px 6px">LOW</span>' : ''}
                  <div style="font-size:12px;color:var(--ink-soft)">${m.qty} ${esc(m.unit)} • Reorder at ${m.reorder_level} • ₹${m.unit_cost}/${esc(m.unit)}</div>
                </div>
                <div style="display:flex;gap:5px">
                  <button class="btn btn-green btn-sm" style="min-height:30px;padding:0 10px" data-restock="${m.id}" type="button">+5</button>
                  <button class="btn btn-outline btn-sm" style="min-height:30px;padding:0 10px" data-use="${m.id}" type="button">−1</button>
                </div>
              </div>`;
            })
            .join('')}
        </div>
        <form id="mat-form" style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:6px">
          <input class="input" name="name" placeholder="New ingredient (e.g. Cheese)" required style="min-height:36px" />
          <input class="input" name="qty" type="number" step="0.5" placeholder="Qty" required style="min-height:36px" />
          <input class="input" name="unit" placeholder="kg/L/pcs" value="kg" style="min-height:36px" />
          <input class="input" name="reorder_level" type="number" step="0.5" placeholder="Min alert" value="5" style="min-height:36px" />
          <input class="input" name="unit_cost" type="number" placeholder="₹/unit" value="100" style="min-height:36px" />
          <button class="btn btn-primary btn-sm" type="submit" style="min-height:36px">+ Add</button>
        </form>
      </div>

      <div class="card">
        <h3 style="margin:0 0 12px">Expense Ledger</h3>
        <form id="exp-form" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
          <select class="select" name="category" style="min-height:38px">
            <option>Dairy &amp; Fresh</option><option>Meat &amp; Poultry</option><option>Vegetables &amp; Spices</option><option>Packaging</option><option>Gas &amp; Power</option><option>Rent &amp; Staff</option><option>Marketing</option>
          </select>
          <input class="input" name="amount" type="number" placeholder="Amount (₹)" required style="min-height:38px" />
          <input class="input" name="note" placeholder="Short note (supplier / bill #)" style="min-height:38px;grid-column:1/-1" />
          <button class="btn btn-dark btn-sm" type="submit" style="grid-column:1/-1">+ Log Expense</button>
        </form>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:320px;overflow-y:auto">
          ${expenses
            .map(
              (ex) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px">
                <div><strong>${esc(ex.category)}</strong><div style="font-size:11.5px;color:var(--ink-soft)">${esc(ex.expense_date)} • ${esc(ex.note || '—')}</div></div>
                <div style="display:flex;align-items:center;gap:8px"><strong class="tnum" style="color:var(--red)">−${inr(ex.amount)}</strong>${isOwner ? `<button class="btn btn-ghost btn-sm" style="min-height:24px;padding:0 6px" data-exdel="${ex.id}" type="button">✕</button>` : ''}</div>
              </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-restock]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/inventory/${b.dataset.restock}`, { method: 'PATCH', body: { add_qty: 5 } });
      renderInventoryPnL(root, slug, isOwner);
    };
  });
  root.querySelectorAll('[data-use]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/inventory/${b.dataset.use}`, { method: 'PATCH', body: { add_qty: -1 } });
      renderInventoryPnL(root, slug, isOwner);
    };
  });
  document.getElementById('mat-form').onsubmit = async (e) => {
    e.preventDefault();
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/inventory`, { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
    toast('Ingredient added!', 'ok');
    renderInventoryPnL(root, slug, isOwner);
  };
  document.getElementById('exp-form').onsubmit = async (e) => {
    e.preventDefault();
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/expenses`, { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
    toast('Expense logged & P&L updated!', 'ok');
    renderInventoryPnL(root, slug, isOwner);
  };
  root.querySelectorAll('[data-exdel]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/expenses/${b.dataset.exdel}`, { method: 'DELETE' });
      renderInventoryPnL(root, slug, isOwner);
    };
  });
}

// ---------- 3. RESERVATIONS & LIVE WAITLIST ----------
export async function renderBookings(root, slug) {
  const [resData, waitData] = await Promise.all([
    apiFetch(`/api/r/${encodeURIComponent(slug)}/reservations`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/waitlist`),
  ]);
  const { reservations } = resData;
  const { waitlist } = waitData;

  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Reservations &amp; Walk-In Waitlist</h1><p>Real-time table bookings &amp; token queue — synced straight from Guest Phone App</p></div>
    </div>

    <div class="pro-grid">
      <div class="card">
        <h3 style="margin:0 0 12px">Table Reservations (${reservations.filter((r) => r.status === 'confirmed').length} Upcoming)</h3>
        <form id="res-form" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
          <input class="input" name="guest_name" placeholder="Guest name" required style="min-height:36px" />
          <input class="input" name="guest_phone" placeholder="Mobile" style="min-height:36px" />
          <input class="input" name="slot_time" type="time" value="20:00" required style="min-height:36px" />
          <input class="input" name="party_size" type="number" min="1" max="20" value="4" placeholder="Guests" style="min-height:36px" />
          <input class="input" name="note" placeholder="Special note (birthday, booth…)" style="min-height:36px;grid-column:1/-1" />
          <button class="btn btn-primary btn-sm" type="submit" style="grid-column:1/-1">+ Add Reservation</button>
        </form>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${reservations
            .map(
              (r) => `<div style="padding:10px 12px;border-radius:12px;background:var(--surface-warm);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <div>
                  <strong>${esc(r.slot_time)} — ${esc(r.guest_name)}</strong> <span class="pill ${r.status === 'confirmed' ? 'pill-new' : r.status === 'seated' ? 'pill-paid' : 'pill-muted'}" style="font-size:10px">${esc(r.status)}</span>
                  <div style="font-size:12px;color:var(--ink-soft)">${r.party_size} guests${r.table_number ? ` • T${r.table_number}` : ''}${r.note ? ` • ${esc(r.note)}` : ''}</div>
                </div>
                ${r.status === 'confirmed' ? `<div style="display:flex;gap:5px"><button class="btn btn-green btn-sm" style="min-height:28px;padding:0 10px" data-rseat="${r.id}" type="button">Seat</button><button class="btn btn-red btn-sm" style="min-height:28px;padding:0 10px" data-rcan="${r.id}" type="button">Cancel</button></div>` : ''}
              </div>`
            )
            .join('') || '<p style="color:var(--ink-soft)">No reservations yet.</p>'}
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 12px">Live Walk-In Waitlist (${waitlist.length} Waiting)</h3>
        <form id="wait-form" style="display:grid;grid-template-columns:2fr 1fr;gap:8px;margin-bottom:14px">
          <input class="input" name="guest_name" placeholder="Walk-in name" required style="min-height:36px" />
          <input class="input" name="party_size" type="number" min="1" max="16" value="2" style="min-height:36px" />
          <button class="btn btn-dark btn-sm" type="submit" style="grid-column:1/-1">+ Issue Waitlist Token</button>
        </form>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${waitlist
            .map(
              (w) => `<div style="padding:12px;border-radius:14px;background:var(--surface-warm);border:1.5px solid var(--brand-border);display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div style="display:flex;align-items:center;gap:12px">
                  <span style="width:42px;height:42px;border-radius:12px;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:900;font-size:17px">#${w.token_no}</span>
                  <div>
                    <strong>${esc(w.guest_name)}</strong>
                    <div style="font-size:12px;color:var(--ink-soft)">${w.party_size} guests • Est. ~${w.est_wait_mins}m • Waiting ${timeAgo(w.created_at)}</div>
                  </div>
                </div>
                <div style="display:flex;gap:5px">
                  <button class="btn btn-green btn-sm" style="min-height:30px;padding:0 10px" data-wseat="${w.id}" type="button">Seat Now</button>
                  <button class="btn btn-outline btn-sm" style="min-height:30px;padding:0 8px" data-wleft="${w.id}" type="button">✕</button>
                </div>
              </div>`
            )
            .join('') || '<p style="color:var(--green)">No walk-in queue right now — tables available!</p>'}
        </div>
      </div>
    </div>
  `;

  document.getElementById('res-form').onsubmit = async (e) => {
    e.preventDefault();
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/reservations`, { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
    toast('Reservation added!', 'ok');
    renderBookings(root, slug);
  };
  document.getElementById('wait-form').onsubmit = async (e) => {
    e.preventDefault();
    const { entry } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/waitlist`, { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
    toast(`Token #${entry.token_no} issued (~${entry.est_wait_mins}m wait)!`, 'ok');
    renderBookings(root, slug);
  };
  root.querySelectorAll('[data-rseat]').forEach((b) => {
    b.onclick = async () => { await apiFetch(`/api/r/${encodeURIComponent(slug)}/reservations/${b.dataset.rseat}`, { method: 'PATCH', body: { status: 'seated' } }); renderBookings(root, slug); };
  });
  root.querySelectorAll('[data-rcan]').forEach((b) => {
    b.onclick = async () => { await apiFetch(`/api/r/${encodeURIComponent(slug)}/reservations/${b.dataset.rcan}`, { method: 'PATCH', body: { status: 'cancelled' } }); renderBookings(root, slug); };
  });
  root.querySelectorAll('[data-wseat]').forEach((b) => {
    b.onclick = async () => { await apiFetch(`/api/r/${encodeURIComponent(slug)}/waitlist/${b.dataset.wseat}`, { method: 'PATCH', body: { status: 'seated' } }); toast('Guest seated!', 'ok'); renderBookings(root, slug); };
  });
  root.querySelectorAll('[data-wleft]').forEach((b) => {
    b.onclick = async () => { await apiFetch(`/api/r/${encodeURIComponent(slug)}/waitlist/${b.dataset.wleft}`, { method: 'PATCH', body: { status: 'left' } }); renderBookings(root, slug); };
  });
}

// ---------- 4. STAFF SHIFTS & TIP POOL SPLITTER ----------
export async function renderStaffShifts(root, slug) {
  const data = await apiFetch(`/api/r/${encodeURIComponent(slug)}/shifts`);
  const { shifts, tipsToday, staffCountToday, tipSharePerStaff } = data;
  const hrsBetween = (a, b) => (((b || Date.now()) - a) / 3600_000).toFixed(1);

  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Staff Shifts, Attendance &amp; Tip Pool</h1><p>Track shift hours &amp; split today’s digital tips fairly in one click</p></div>
    </div>

    <div class="pnl-strip">
      <div class="pnl-box"><small>Tips Collected Today</small><strong class="tnum" style="color:var(--green)">${inr(tipsToday)}</strong></div>
      <div class="pnl-box"><small>Staff on Shift Today</small><strong class="tnum">${staffCountToday}</strong></div>
      <div class="pnl-box"><small>Equal Share / Person</small><strong class="tnum" style="color:var(--brand)">${inr(tipSharePerStaff)}</strong></div>
    </div>

    <div class="pro-grid">
      <form class="card" id="shift-in-form" style="display:flex;flex-direction:column;gap:10px;align-self:start">
        <h3 style="margin:0">Clock In Staff Member</h3>
        <div class="field"><label>Staff Name</label><input class="input" name="user_name" placeholder="e.g. Arjun Verma" required /></div>
        <div class="field"><label>Role / Station</label><select class="select" name="role"><option>Waiter / Captain</option><option>Pizza Chef</option><option>Biryani Ustad</option><option>Tandoor Chef</option><option>Grill &amp; Burger</option><option>Barista / Cashier</option></select></div>
        <button class="btn btn-primary" type="submit">⏱ Clock In Now</button>
      </form>

      <div class="card table-scroll" style="padding:0">
        <table class="data-table">
          <thead><tr><th>Staff</th><th>Role</th><th>Clock In</th><th>Hours</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${shifts
              .map(
                (s) => `<tr>
                  <td><strong>${esc(s.user_name)}</strong></td>
                  <td>${esc(s.role)}</td>
                  <td style="font-size:12px">${formatTime(s.clock_in)}</td>
                  <td class="tnum"><strong>${hrsBetween(s.clock_in, s.clock_out)}h</strong></td>
                  <td><span class="pill ${s.clock_out ? 'pill-muted' : 'pill-live'}">${s.clock_out ? 'Completed' : 'On Duty'}</span></td>
                  <td>${!s.clock_out ? `<button class="btn btn-outline btn-sm" data-clockout="${s.id}" type="button">Clock Out</button>` : formatTime(s.clock_out)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('shift-in-form').onsubmit = async (e) => {
    e.preventDefault();
    await apiFetch(`/api/r/${encodeURIComponent(slug)}/shifts/clock-in`, { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
    toast('Staff clocked in!', 'ok');
    renderStaffShifts(root, slug);
  };
  root.querySelectorAll('[data-clockout]').forEach((b) => {
    b.onclick = async () => {
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/shifts/${b.dataset.clockout}/clock-out`, { method: 'POST' });
      toast('Shift clocked out!', 'ok');
      renderStaffShifts(root, slug);
    };
  });
}

// ---------- 5. CONSENT-ONLY WHATSAPP CAMPAIGNS ----------
export async function renderCampaigns(root, slug, isOwner) {
  const { campaigns, consentedCount } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/campaigns`);

  root.innerHTML = `
    <div class="admin-head">
      <div><h1>Consent-Only WhatsApp Campaigns</h1><p>Bring repeat guests back with weekend combos — strictly sent ONLY to opted-in guests</p></div>
      <span class="pill pill-live">✓ ${consentedCount} Verified Opt-In Guests</span>
    </div>

    <div class="pro-grid">
      <form class="card" id="camp-form" style="display:flex;flex-direction:column;gap:12px">
        <h3 style="margin:0">New Broadcast Campaign</h3>
        <div class="field"><label>Campaign Title</label><input class="input" name="title" placeholder="Weekend Family Feast Offer" required /></div>
        <div class="field"><label>WhatsApp Message</label><textarea class="textarea" name="message" placeholder="Craving fresh wood-fired pizza or dum biryani tonight? Show this message for a free starter on tables of 4+!" required></textarea></div>
        <div style="font-size:12px;color:var(--ink-soft);background:var(--surface-warm);padding:10px;border-radius:10px">
          🔒 Server strictly verifies <code>whatsapp_consent = 1</code> and auto-appends <em>"Reply STOP to opt out"</em>.
        </div>
        ${isOwner ? `<button class="btn btn-green" type="submit">📣 Send to ${consentedCount} Opted-In Guests</button>` : '<span class="pill pill-muted">Owner role required to launch campaigns</span>'}
      </form>

      <div class="card">
        <h3 style="margin:0 0 12px">Sent Campaign History</h3>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${campaigns
            .map(
              (c) => `<div style="padding:12px;border-radius:12px;background:var(--surface-warm);border:1px solid var(--border)">
                <div style="display:flex;justify-content:space-between;align-items:center"><strong>${esc(c.title)}</strong><span class="pill pill-paid">${c.recipients_count} sent</span></div>
                <div style="font-size:12.5px;color:var(--ink-muted);margin:6px 0">${esc(c.message)}</div>
                <small style="color:var(--ink-soft)">${formatDate(c.created_at)} • ${esc(c.status)}</small>
              </div>`
            )
            .join('') || '<p style="color:var(--ink-soft)">No campaigns sent yet. Send your first weekend promo!</p>'}
        </div>
      </div>
    </div>
  `;

  const cf = document.getElementById('camp-form');
  if (cf) {
    cf.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const { campaign } = await apiFetch(`/api/r/${encodeURIComponent(slug)}/campaigns`, {
          method: 'POST',
          body: Object.fromEntries(new FormData(cf).entries()),
        });
        toast(`Campaign "${campaign.title}" dispatched to ${campaign.recipients_count} consented guests!`, 'ok');
        renderCampaigns(root, slug, isOwner);
      } catch (err) {
        toast(err.message, 'err');
      }
    };
  }
}
