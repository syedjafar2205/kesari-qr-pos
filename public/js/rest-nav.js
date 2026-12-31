// Reusable Editorial Top Navigation Bar for all 3 standalone restaurant URLs
import { apiFetch, applyBrandColor, esc, getRouteBase, getSlugFromPath } from '/js/api.js';

export function mountRestNav({ active = 'dashboard', restaurant = null } = {}) {
  // Never show duplicate top bar when embedded inside the dashboard sidebar workspace
  if (window.self !== window.top) return;
  if (document.getElementById('rest-topnav')) return;
  const base = getRouteBase();
  const slug = getSlugFromPath();
  const name = restaurant?.name || (slug === 'ember-and-bun' ? 'Ember & Bun' : slug === 'nizams-biryani' ? "Nizam's Royal Biryani" : 'Kesari Cafe');
  const initial = name.charAt(0).toUpperCase();

  const DEMO_SLUGS = new Set(['kesari-cafe', 'ember-and-bun', 'nizams-biryani']);
  const isRealTenant = Boolean(window.__ZAVLO_TENANT__) || !DEMO_SLUGS.has(slug);
  const tabs = [
    { key: 'dashboard', label: 'Dashboard', icon: '📊', href: `${base}/dashboard`, badgeId: 'rnav-pay-badge' },
    { key: 'kitchen', label: 'Kitchen', icon: '🍳', href: `${base}/dashboard?view=kitchen` },
    { key: 'display', label: 'TV Board', icon: '📺', href: `${base}/dashboard?view=display` },
    { key: 'qr', label: 'QR Codes', icon: '🖨', href: `${base}/dashboard?view=qr` },
  ];

  const header = document.createElement('header');
  header.id = 'rest-topnav';
  header.className = 'rnav no-print';
  header.innerHTML = `
    <div class="rnav-inner">
      <div style="display:flex;align-items:center;gap:8px;min-width:0">
        ${isRealTenant ? '' : '<a class="rnav-home" href="/" title="All demo restaurants">← All</a>'}
        <a class="rnav-brand" href="${esc(base)}/dashboard">
          ${slug === 'stack-burg'
            ? `<img src="/images/stackburg/logo.png" alt="${esc(name)}" style="height:28px;width:auto;display:block;object-fit:contain" />`
            : `<span class="rnav-mark" id="rnav-mark">${esc(initial)}</span><span class="rnav-name" id="rnav-name">${esc(name)}</span>`}
        </a>
      </div>
      <nav class="rnav-tabs" aria-label="Restaurant pages">
        ${tabs
          .map(
            (t) => `<a class="rnav-tab ${t.key === active ? 'active' : ''}" href="${esc(t.href)}">
              <span>${t.icon}</span><span>${esc(t.label)}</span>${t.badgeId ? `<span class="rnav-badge" id="${t.badgeId}" style="display:none">0</span>` : ''}
            </a>`
          )
          .join('')}
      </nav>
    </div>
  `;
  document.body.prepend(header);

  // Sync brand name/color live if not passed in
  apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`)
    .then((d) => {
      if (!d?.restaurant) return;
      applyBrandColor(d.restaurant.brand_color);
      const nm = document.getElementById('rnav-name');
      const mk = document.getElementById('rnav-mark');
      if (nm) nm.textContent = d.restaurant.name;
      if (mk) mk.textContent = d.restaurant.name.charAt(0).toUpperCase();
    })
    .catch(() => {});

  // Hide owner-only QR Codes tab for staff/employee logins
  apiFetch('/api/auth/me')
    .then((me) => {
      const isOwnerUser = me?.user?.role === 'owner';
      if (!isOwnerUser) {
        header.querySelectorAll('.rnav-tab').forEach((tab) => {
          if (tab.getAttribute('href')?.includes('view=qr')) tab.style.display = 'none';
        });
      }
    })
    .catch(() => {});

  // Light check for pending UPI payments badge (only visible when signed in)
  apiFetch(`/api/r/${encodeURIComponent(slug)}/dashboard`)
    .then((d) => {
      const pendingTables = new Set((d.openOrders || []).filter((o) => o.payment_status === 'pending_verification').map((o) => o.table_number));
      const badge = document.getElementById('rnav-pay-badge');
      if (badge) {
        badge.textContent = String(pendingTables.size);
        badge.style.display = pendingTables.size > 0 ? 'inline-flex' : 'none';
      }
    })
    .catch(() => {});
}
