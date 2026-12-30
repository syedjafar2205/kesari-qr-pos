// Shared API, SSE live events, formatting, brand theming & toast helper

const ALIAS_TO_SLUG = {
  restaurant1: 'kesari-cafe',
  reteun1: 'kesari-cafe',
  'kesari-cafe': 'kesari-cafe',
  restaurant2: 'ember-and-bun',
  reteun2: 'ember-and-bun',
  'ember-and-bun': 'ember-and-bun',
  restaurant3: 'nizams-biryani',
  reteun3: 'nizams-biryani',
  'nizams-biryani': 'nizams-biryani',
  restaurant4: 'stack-burg',
  reteun4: 'stack-burg',
  'stack-burg': 'stack-burg',
};

const SLUG_TO_KEY = {
  'kesari-cafe': 'kesari-cafe',
  'ember-and-bun': 'ember-and-bun',
  'nizams-biryani': 'nizams-biryani',
  'stack-burg': 'stack-burg',
};

const RESERVED_ROOT_PATHS = new Set(['', 'kitchen', 'display', 'admin', 'dashboard', 'automation', 'qr', 'qr-print', 'playbook', 'table', 'print', 'guest', 'r', 'demo', 'superadmin', 'api', 'css', 'js', 'images']);

export function getRouteBase() {
  if (window.__ZAVLO_TENANT__ && !window.location.pathname.startsWith(`/${window.__ZAVLO_TENANT__}`)) return '';
  const m = window.location.pathname.match(/^\/(restaurant[1-4]|reteun[1-4]|kesari-cafe|ember-and-bun|nizams-biryani|stack-burg)(?:\/|$)/);
  if (m) return `/${m[1]}`;
  const rm = window.location.pathname.match(/^\/r\/([^/]+)/);
  if (rm) return `/r/${rm[1]}`;
  const first = window.location.pathname.split('/')[1] || '';
  if (first && !RESERVED_ROOT_PATHS.has(first)) return `/${first}`;
  const slug = getSlugFromPath();
  return `/${SLUG_TO_KEY[slug] || slug}`;
}

export function getSlugFromPath() {
  if (window.__ZAVLO_TENANT__) return window.__ZAVLO_TENANT__;
  const am = window.location.pathname.match(/^\/(restaurant[1-4]|reteun[1-4]|kesari-cafe|ember-and-bun|nizams-biryani|stack-burg)(?:\/|$)/);
  if (am) return ALIAS_TO_SLUG[am[1]];
  const m = window.location.pathname.match(/^\/r\/([^/]+)/);
  if (m) return decodeURIComponent(m[1]);
  const first = window.location.pathname.split('/')[1] || '';
  if (first && !RESERVED_ROOT_PATHS.has(first)) return decodeURIComponent(first);
  const params = new URLSearchParams(window.location.search);
  const p = params.get('r') || params.get('slug') || params.get('restaurant');
  if (p) return ALIAS_TO_SLUG[p] || p;
  return 'kesari-cafe';
}

export function getTableFromPath() {
  const m = window.location.pathname.match(/\/table\/(\d+)/);
  if (m) return Number(m[1]);
  const params = new URLSearchParams(window.location.search);
  return Number(params.get('table') || 7);
}

export function applyBrandColor(hex) {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
  const root = document.documentElement;
  root.style.setProperty('--brand', hex);
  root.style.setProperty('--brand-dark', shadeColor(hex, -14));
}

function shadeColor(hex, pct) {
  const num = parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((num >> 16) + Math.round(2.55 * pct));
  const g = clamp(((num >> 8) & 0xff) + Math.round(2.55 * pct));
  const b = clamp((num & 0xff) + Math.round(2.55 * pct));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function inr(amount) {
  const n = Math.round(Number(amount) || 0);
  return `₹${n.toLocaleString('en-IN')}`;
}

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function timeAgo(ts) {
  const diffSec = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
  if (diffSec < 45) return 'now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} min`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m`;
}

export function formatTime(ts) {
  return new Date(Number(ts)).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDate(ts) {
  return new Date(Number(ts)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function toast(message, type = 'info') {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

export function connectEvents(slug, handlers, onState) {
  const es = new EventSource(`/api/r/${encodeURIComponent(slug)}/events`);
  es.onopen = () => onState?.(true);
  es.onerror = () => onState?.(false);
  for (const [ev, fn] of Object.entries(handlers)) {
    es.addEventListener(ev, (e) => {
      try {
        fn(JSON.parse(e.data));
      } catch {
        fn({});
      }
    });
  }
  return es;
}

export function playChime(type = 'order') {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = type === 'alert' ? [880, 660, 880] : [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.3);
    });
  } catch {
    // Audio blocked until user gesture
  }
}

// Register PWA Service Worker for full-screen installable mobile/tablet app
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
