// 3D Isometric Animated Restaurant Room Renderer — Spacious Zero-Overlap Edition
// Renders 6 spacious tables per floor page (supports Page 1, Page 2, ... up to any table count!)
// Dedicated top overlay layer guarantees labels, bells & bill badges are NEVER clipped behind tables.

import { esc, inr } from '/js/api.js';

export const TABLES_PER_FLOOR_PAGE = 6;

function isoBox(x, y, a, b, h, topFill, leftFill, rightFill, stroke = 'rgba(0,0,0,0.18)') {
  const cos = 0.866;
  const sin = 0.5;
  const p = (u, v, z = 0) => [
    (x + (u - v) * cos).toFixed(1),
    (y + (u + v) * sin - z).toFixed(1),
  ];
  const p00 = p(-a, -b, h);
  const p10 = p(a, -b, h);
  const p11 = p(a, b, h);
  const p01 = p(-a, b, h);
  const b10 = p(a, -b, 0);
  const b11 = p(a, b, 0);
  const b01 = p(-a, b, 0);

  return `
    <polygon points="${p01} ${p11} ${b11} ${b01}" fill="${leftFill}" stroke="${stroke}" stroke-width="0.6" stroke-linejoin="round"/>
    <polygon points="${p10} ${p11} ${b11} ${b10}" fill="${rightFill}" stroke="${stroke}" stroke-width="0.6" stroke-linejoin="round"/>
    <polygon points="${p00} ${p10} ${p11} ${p01}" fill="${topFill}" stroke="${stroke}" stroke-width="0.6" stroke-linejoin="round"/>
  `;
}

function isoChair(x, y, face = 'br', seated = false, shirtColor = '#F26B1D') {
  const seat = isoBox(x, y, 12, 12, 18, '#D49A5A', '#9A6331', '#7A4C22');
  const leg = (ox, oy) => isoBox(x + ox, y + oy, 2.2, 2.2, 16, '#7A4C22', '#5C3718', '#4A2B12');

  let back = '';
  if (face === 'br') back = isoBox(x - 9, y - 5, 12, 2.4, 40, '#D9A366', '#8C582B', '#6E431E');
  else if (face === 'bl') back = isoBox(x + 9, y - 5, 2.4, 12, 40, '#D9A366', '#8C582B', '#6E431E');
  else if (face === 'tr') back = isoBox(x - 9, y + 5, 2.4, 12, 40, '#D9A366', '#8C582B', '#6E431E');
  else back = isoBox(x + 9, y + 5, 12, 2.4, 40, '#D9A366', '#8C582B', '#6E431E');

  const diner = seated
    ? `<g class="iso-diner">
         <ellipse cx="${x}" cy="${y - 28}" rx="8.5" ry="6.5" fill="${shirtColor}"/>
         <circle cx="${x}" cy="${y - 40}" r="6.8" fill="#F1C29B"/>
         <path d="M${x - 6.6} ${y - 41} C${x - 5.8} ${y - 48} ${x + 5.8} ${y - 48} ${x + 6.6} ${y - 41} Z" fill="#2A1E17"/>
       </g>`
    : '';

  const front = face === 'tr' || face === 'tl';
  return `
    <g>
      <ellipse cx="${x}" cy="${y + 3}" rx="15" ry="8.5" fill="rgba(0,0,0,0.28)"/>
      ${!front ? back : ''}
      ${leg(-7, 4)}${leg(7, 4)}
      ${seat}
      ${diner}
      ${front ? back : ''}
    </g>
  `;
}

function isoBrassPot(x, y, glowColor = '#A7F3D0', active = true) {
  return `
    <g transform="translate(${x}, ${y})">
      <ellipse cx="0" cy="4" rx="14" ry="7" fill="rgba(0,0,0,0.34)"/>
      <ellipse cx="0" cy="-7" rx="13.5" ry="11.5" fill="url(#potMetal)"/>
      <ellipse cx="0" cy="-14" rx="11" ry="4.8" fill="#1F2937"/>
      <ellipse cx="0" cy="-14" rx="9" ry="3.6" fill="${glowColor}" opacity="${active ? '0.95' : '0.42'}"/>
      ${active ? `
        <ellipse cx="-2" cy="-14.5" rx="3.8" ry="1.4" fill="#FFFFFF" opacity="0.65"/>
        <ellipse cx="0" cy="-14" rx="15" ry="7" fill="${glowColor}" opacity="0.18" class="iso-pot-halo"/>
        <g class="steam-icon">
          <path d="M-5 -20 C-8 -28 -2 -32 -5 -40" stroke="${glowColor}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
          <path d="M0 -21 C-3 -30 4 -35 1 -44" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" fill="none"/>
          <path d="M6 -20 C9 -27 3 -31 6 -38" stroke="${glowColor}" stroke-width="2" stroke-linecap="round" fill="none"/>
        </g>
      ` : ''}
    </g>
  `;
}

function isoTableProps(x, y, status) {
  const napkins = `
    <g transform="translate(${x - 21}, ${y - 36})">
      ${isoBox(0, 0, 9.5, 7.5, 4.5, '#F6C8B6', '#D99E8A', '#C48470', 'rgba(0,0,0,0.12)')}
      ${isoBox(1, -4.5, 8.5, 6.5, 3, '#FCE4D8', '#E2AF9C', '#CF937E', 'rgba(0,0,0,0.1)')}
    </g>
  `;
  const qrStand = `
    <g transform="translate(${x + 4}, ${y - 40})">
      ${isoBox(0, 0, 6.5, 3.2, 15, '#1E293B', '#0F172A', '#334155', 'rgba(255,255,255,0.14)')}
      <rect x="-3.2" y="-13" width="6.4" height="6.4" rx="1" fill="#FFFFFF" transform="skewY(-22)"/>
      <rect x="-1.8" y="-11.6" width="3.6" height="3.6" fill="#111" transform="skewY(-22)"/>
    </g>
  `;
  if (status === 'needs_cleaning') {
    return `
      ${isoBox(x - 10, y - 34, 10, 8.5, 4, '#CBD5E1', '#94A3B8', '#64748B')}
      ${isoBox(x - 9, y - 38, 7.5, 6.5, 4, '#E2E8F0', '#94A3B8', '#64748B')}
      <g class="iso-sparkle" transform="translate(${x + 8}, ${y - 54})">
        <path d="M0 -8 L2 -2 L8 0 L2 2 L0 8 L-2 2 L-8 0 L-2 -2 Z" fill="#60A5FA"/>
      </g>
    `;
  }
  return `${napkins}${qrStand}`;
}

function getHaloColor(status) {
  return status === 'calling' ? '#EF4444'
    : status === 'bill_requested' ? '#F59E0B'
    : status === 'needs_cleaning' ? '#3B82F6'
    : status === 'occupied' ? '#F26B1D'
    : '#10B981';
}

// Layer 1: Only the 3D table geometry (back-to-front painter sorted)
function renderTableGeometry(t, orders, calling, isSelected, pos) {
  const { x, y } = pos;
  const status = calling ? 'calling' : t.status;
  const seated = orders.length ? Math.min(t.seats, orders[0].party_size || 2) : 0;
  const isLarge = t.seats >= 6;
  const isMed = t.seats >= 4;
  const halfA = isLarge ? 46 : isMed ? 38 : 29;
  const halfB = 22;
  const haloColor = getHaloColor(status);
  const potGlow =
    status === 'calling' ? '#FCA5A5'
    : status === 'bill_requested' ? '#FDE68A'
    : status === 'occupied' ? '#B9FBE8'
    : '#94A3B8';
  const shirtPalette = ['#F26B1D', '#2563EB', '#10B981', '#D97706', '#EC4899', '#8B5CF6'];

  const backChairs = isLarge
    ? `${isoChair(x - 24, y - 32, 'br', seated >= 1, shirtPalette[0])}${isoChair(x + 6, y - 46, 'br', seated >= 2, shirtPalette[1])}`
    : isMed
    ? `${isoChair(x - 15, y - 34, 'br', seated >= 1, shirtPalette[0])}${isoChair(x + 22, y - 16, 'bl', seated >= 2, shirtPalette[1])}`
    : `${isoChair(x - 10, y - 32, 'br', seated >= 1, shirtPalette[0])}`;

  const frontChairs = isLarge
    ? `${isoChair(x - 16, y + 32, 'tl', seated >= 3, shirtPalette[2])}${isoChair(x + 22, y + 18, 'tl', seated >= 4, shirtPalette[3])}`
    : isMed
    ? `${isoChair(x - 24, y + 16, 'tl', seated >= 3, shirtPalette[2])}${isoChair(x + 12, y + 32, 'tl', seated >= 4, shirtPalette[3])}`
    : `${isoChair(x + 10, y + 28, 'tl', seated >= 2, shirtPalette[2])}`;

  const topColor = isSelected ? '#F2BE7E' : status === 'occupied' ? '#D69553' : status === 'bill_requested' ? '#DFA55D' : '#C78A4E';

  return `
    <g class="iso-table-node ${isSelected ? 'selected' : ''} ${status}" data-iso-table="${t.number}" role="button" tabindex="0" aria-label="Table ${t.number} ${status}">
      <ellipse cx="${x}" cy="${y + 8}" rx="${halfA + 22}" ry="${halfB + 18}" fill="${haloColor}" opacity="${isSelected ? '0.32' : status === 'free' ? '0.10' : '0.22'}"/>
      ${status === 'calling' ? `<ellipse cx="${x}" cy="${y + 8}" rx="${halfA + 16}" ry="${halfB + 14}" fill="none" stroke="#EF4444" stroke-width="3" class="iso-floor-ripple"/>` : ''}
      ${status === 'bill_requested' ? `<ellipse cx="${x}" cy="${y + 8}" rx="${halfA + 16}" ry="${halfB + 14}" fill="none" stroke="#F59E0B" stroke-width="2.5" class="iso-floor-ripple"/>` : ''}
      <ellipse cx="${x + 6}" cy="${y + 12}" rx="${halfA + 8}" ry="${halfB + 10}" fill="rgba(0,0,0,0.34)"/>
      ${backChairs}
      ${isoBox(x - halfA * 0.52, y + halfA * 0.3, 4.2, 4.2, 34, '#6B421D', '#523214', '#3E250E')}
      ${isoBox(x + halfA * 0.52, y - halfA * 0.3, 4.2, 4.2, 34, '#6B421D', '#523214', '#3E250E')}
      ${isoBox(x + halfA * 0.52, y + halfA * 0.3, 4.2, 4.2, 34, '#6B421D', '#523214', '#3E250E')}
      ${isoBox(x - halfA * 0.52, y - halfA * 0.3, 4.2, 4.2, 34, '#6B421D', '#523214', '#3E250E')}
      ${isoBox(x, y - 34, halfA, halfB, 8, topColor, '#9B6432', '#73471F')}
      ${isoTableProps(x, y - 8, status)}
      ${status !== 'free' && status !== 'needs_cleaning' ? isoBrassPot(x + 17, y - 34, potGlow, true) : isoBrassPot(x + 15, y - 34, '#94A3B8', false)}
      ${frontChairs}
    </g>
  `;
}

// Layer 2 (TOP OVERLAY): All labels, bells & status badges ALWAYS render on top — zero overlap ever!
function renderTableOverlay(t, orders, calling, isSelected, pos) {
  const { x, y } = pos;
  const total = orders.reduce((s, o) => s + o.total, 0);
  const status = calling ? 'calling' : t.status;
  const haloColor = getHaloColor(status);

  const badge = calling
    ? `<g class="iso-float-bell" transform="translate(${x}, ${y - 98})">
         <circle r="18" fill="#DC2626" stroke="#fff" stroke-width="2.2"/>
         <text y="6" text-anchor="middle" font-size="18">🔔</text>
       </g>`
    : status === 'bill_requested'
    ? `<g class="iso-float-bob" transform="translate(${x}, ${y - 96})">
         <rect x="-17" y="-17" width="34" height="34" rx="10" fill="#F59E0B" stroke="#fff" stroke-width="2.2"/>
         <text y="6" text-anchor="middle" font-size="18">🧾</text>
       </g>`
    : status === 'needs_cleaning'
    ? `<g class="iso-float-bob" transform="translate(${x}, ${y - 94})">
         <rect x="-17" y="-17" width="34" height="34" rx="10" fill="#2563EB" stroke="#fff" stroke-width="2.2"/>
         <text y="6" text-anchor="middle" font-size="17">✨</text>
       </g>`
    : '';

  const tagLabel =
    status === 'calling' ? `T${t.number} • WAITER!`
    : status === 'bill_requested' ? `T${t.number} • ${inr(total)}`
    : status === 'occupied' ? `T${t.number} • ${inr(total)}`
    : status === 'needs_cleaning' ? `T${t.number} • Clean`
    : `T${t.number} • Free`;

  return `
    <g class="iso-overlay-node" data-iso-table="${t.number}" style="cursor:pointer">
      ${badge}
      <g transform="translate(${x}, ${y + 62})">
        <rect x="-52" y="-13" width="104" height="25" rx="12.5" fill="${isSelected ? '#161616' : 'rgba(15,23,42,0.94)'}" stroke="${haloColor}" stroke-width="${isSelected ? '2.4' : '1.6'}"/>
        <text y="4" text-anchor="middle" fill="#FFFFFF" font-size="11.5" font-weight="800" font-family="Plus Jakarta Sans, Segoe UI, sans-serif">${esc(tagLabel)}</text>
      </g>
    </g>
  `;
}

function renderTuftedWall() {
  let panels = '';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 11; c++) {
      const dark = (r + c) % 2 === 0;
      const fill = dark ? 'url(#tuftDark)' : 'url(#tuftOlive)';
      const x0 = 40 + c * 54;
      const y0 = 285 - c * 28 + r * 36;
      panels += `<polygon points="${x0},${y0} ${x0 + 52},${y0 - 27} ${x0 + 52},${y0 + 6} ${x0},${y0 + 33}" fill="${fill}" stroke="#141914" stroke-width="1.4" opacity="0.96"/>`;
    }
  }
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 9; c++) {
      const dark = (r + c + 1) % 2 === 0;
      const fill = dark ? 'url(#tuftDark)' : 'url(#tuftOlive)';
      const x0 = 620 + c * 54;
      const y0 = -12 + c * 28 + r * 36;
      panels += `<polygon points="${x0},${y0} ${x0 + 52},${y0 + 27} ${x0 + 52},${y0 + 60} ${x0},${y0 + 33}" fill="${fill}" stroke="#141914" stroke-width="1.4" opacity="0.92"/>`;
    }
  }
  return panels;
}

function renderWoodPlanks() {
  let lines = '';
  for (let i = -8; i <= 16; i++) {
    const x1 = 20 + i * 58;
    lines += `<line x1="${x1}" y1="680" x2="${x1 + 580}" y2="335" stroke="#3D1708" stroke-width="1.6" opacity="0.45"/>`;
  }
  return lines;
}

// Distinct 3D Isometric WAITER / SERVICE STATION (teal-slate marble counter — totally different from customer wood tables!)
function renderWaiterStation(callingCount, isAlerted) {
  const x = 132;
  const y = 398;
  const glow = isAlerted ? '#EF4444' : '#14B8A6';
  return `
    <g class="iso-waiter-station" transform="translate(0,0)">
      <!-- Dedicated cool teal-slate floor rug so staff area reads separately at a glance -->
      <ellipse cx="${x}" cy="${y + 18}" rx="68" ry="38" fill="${glow}" opacity="${isAlerted ? '0.28' : '0.16'}"/>
      ${isAlerted ? `<ellipse cx="${x}" cy="${y + 18}" rx="62" ry="34" fill="none" stroke="#EF4444" stroke-width="2.6" class="iso-floor-ripple"/>` : ''}
      <ellipse cx="${x + 4}" cy="${y + 20}" rx="56" ry="26" fill="rgba(0,0,0,0.42)"/>

      <!-- Solid dark slate / brushed steel base cabinet (NOT wooden dining legs!) -->
      ${isoBox(x, y + 6, 40, 22, 42, '#334155', '#1E293B', '#0F172A', 'rgba(148,163,184,0.3)')}
      <!-- Crisp teal-marble counter top -->
      ${isoBox(x, y - 36, 44, 25, 7, '#0F766E', '#0D9488', '#115E59', 'rgba(204,251,241,0.35)')}

      <!-- Standing Waiter in crisp white shirt & dark charcoal apron -->
      <g class="iso-diner">
        <ellipse cx="${x - 8}" cy="${y - 44}" rx="10" ry="7" fill="#0F172A"/>
        <rect x="${x - 16}" y="${y - 68}" width="16" height="24" rx="6" fill="#FFFFFF"/>
        <rect x="${x - 14}" y="${y - 59}" width="12" height="16" rx="2" fill="#0F172A"/>
        <circle cx="${x - 8}" cy="${y - 77}" r="8" fill="#F1C29B"/>
        <path d="M${x - 15.6} ${y - 78} C${x - 14.5} ${y - 88} ${x - 1.5} ${y - 88} ${x - 0.4} ${y - 78} Z" fill="#1F2937"/>
      </g>

      <!-- Water pitcher & glasses + Stainless tray + Brass Counter Bell -->
      <g transform="translate(${x + 18}, ${y - 42})">
        <ellipse cx="0" cy="0" rx="14" ry="7" fill="#CBD5E1" stroke="#64748B" stroke-width="1"/>
        <rect x="-6" y="-14" width="8" height="14" rx="3" fill="#BAE6FD" stroke="#0284C7" stroke-width="1"/>
        <circle cx="8" cy="-4" r="4.5" fill="#FBBF24" stroke="#B45309" stroke-width="1"/>
      </g>

      <!-- Clear Always-On-Top Label Pill -->
      <g transform="translate(${x}, ${y + 68})">
        <rect x="-58" y="-13" width="116" height="25" rx="12.5" fill="${isAlerted ? '#7F1D1D' : '#0F172A'}" stroke="${glow}" stroke-width="2"/>
        <text y="4" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="800" font-family="Plus Jakarta Sans, Segoe UI, sans-serif">${isAlerted ? `WAITER • ${callingCount} CALL!` : 'WAITER DESK'}</text>
      </g>
    </g>
  `;
}

// Spacious 6-table grid per floor page — shifted neatly right to give the Waiter Desk its own zone!
const SLOTS_6 = [
  { x: 355, y: 340 }, // Slot 1 (back-left)
  { x: 605, y: 265 }, // Slot 2 (back-center)
  { x: 865, y: 345 }, // Slot 3 (back-right)
  { x: 390, y: 540 }, // Slot 4 (front-left)
  { x: 650, y: 475 }, // Slot 5 (front-center)
  { x: 905, y: 540 }, // Slot 6 (front-right)
];

export function renderIsometricFloorSvg({ restaurantName, tables, openByTable, waiterAlertTables, selectedTable, page = 1 }) {
  const totalPages = Math.max(1, Math.ceil(tables.length / TABLES_PER_FLOOR_PAGE));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const slice = tables.slice((safePage - 1) * TABLES_PER_FLOOR_PAGE, safePage * TABLES_PER_FLOOR_PAGE);

  const placed = slice.map((t, i) => ({
    table: t,
    orders: openByTable.get(t.number) || [],
    calling: waiterAlertTables.has(t.number),
    pos: SLOTS_6[i],
  }));
  placed.sort((a, b) => a.pos.y - b.pos.y);

  return `
  <svg class="iso-room-svg" viewBox="0 0 1100 680" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Interactive 3D Restaurant Floor Plan Page ${safePage}">
    <defs>
      <linearGradient id="floorGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#6B2D12"/>
        <stop offset="55%" stop-color="#55220C"/>
        <stop offset="100%" stop-color="#391406"/>
      </linearGradient>
      <radialGradient id="roomGlow" cx="52%" cy="34%" r="60%">
        <stop offset="0%" stop-color="#FDE68A" stop-opacity="0.32"/>
        <stop offset="55%" stop-color="#F26B1D" stop-opacity="0.10"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="tuftOlive" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#526438"/>
        <stop offset="50%" stop-color="#3D4C29"/>
        <stop offset="100%" stop-color="#28331B"/>
      </linearGradient>
      <linearGradient id="tuftDark" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#45443C"/>
        <stop offset="50%" stop-color="#31302A"/>
        <stop offset="100%" stop-color="#1E1D19"/>
      </linearGradient>
      <radialGradient id="potMetal" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#64748B"/>
        <stop offset="45%" stop-color="#273242"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </radialGradient>
    </defs>

    <rect width="1100" height="680" rx="22" fill="#18120F"/>
    <g>${renderTuftedWall()}</g>

    <!-- Raised Kitchen Pass Window (clear above back-left table!) -->
    <g>
      <polygon points="185,120 330,45 330,118 185,193" fill="#1E293B" stroke="#D9A366" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="193,125 322,58 322,114 193,181" fill="#3B210E"/>
      <polygon points="193,125 322,58 322,86 193,153" fill="#F26B1D" opacity="0.28"/>
      <text x="258" y="135" fill="#FFE6CC" font-size="11.5" font-weight="800" text-anchor="middle" transform="rotate(-27.5 258 135)" font-family="Plus Jakarta Sans, sans-serif">KITCHEN PASS</text>
    </g>

    <!-- Raised Chalkboard Menu (clear above back-right table!) -->
    <g>
      <polygon points="755,82 950,183 950,256 755,155" fill="#133A23" stroke="#6E431E" stroke-width="6" stroke-linejoin="round"/>
      <text x="852" y="156" fill="#ECFDF5" font-size="14" font-weight="800" text-anchor="middle" transform="rotate(27.5 852 156)" font-family="Plus Jakarta Sans, sans-serif">${esc(restaurantName.toUpperCase())}</text>
      <text x="852" y="177" fill="#A7F3D0" font-size="10.5" font-weight="700" text-anchor="middle" transform="rotate(27.5 852 177)" font-family="Plus Jakarta Sans, sans-serif">FLOOR PAGE ${safePage} OF ${totalPages}</text>
    </g>

    <!-- Spacious Wooden Isometric Floor -->
    <polygon points="620,175 1075,415 505,710 15,445" fill="url(#floorGrad)" stroke="#2A0F05" stroke-width="3"/>
    <g>${renderWoodPlanks()}</g>
    <polygon points="620,175 1075,415 505,710 15,445" fill="url(#roomGlow)" pointer-events="none"/>

    <!-- Layer 1: Dedicated Waiter Service Desk + 3D Customer Dining Tables -->
    <g>${placed.map(({ table, orders, calling, pos }) => renderTableGeometry(table, orders, calling, Number(selectedTable) === table.number, pos)).join('')}</g>
    ${renderWaiterStation(placed.filter((p) => p.calling).length, placed.some((p) => p.calling))}

    <!-- Live Dispatch Line from Waiter Desk -> Calling Customer Table(s) -->
    ${placed
      .filter((p) => p.calling)
      .map(
        (p) => `<path d="M132,362 Q ${(132 + p.pos.x) / 2},${Math.min(340, p.pos.y) - 90} ${p.pos.x},${p.pos.y - 44}" fill="none" stroke="#FCA5A5" stroke-width="3" stroke-dasharray="8 6" class="iso-dispatch-line"/>`
      )
      .join('')}

    <!-- Subtle Spotlight Shafts -->
    <polygon points="540,-10 400,260 680,260" fill="#FDE68A" opacity="0.055" pointer-events="none"/>
    <polygon points="270,-10 130,360 410,360" fill="#FDBA74" opacity="0.045" pointer-events="none"/>

    <!-- Layer 2 (TOP): Labels, Bells & Status Badges (NEVER obscured by another table!) -->
    <g>${placed.map(({ table, orders, calling, pos }) => renderTableOverlay(table, orders, calling, Number(selectedTable) === table.number, pos)).join('')}</g>
  </svg>
  `;
}
