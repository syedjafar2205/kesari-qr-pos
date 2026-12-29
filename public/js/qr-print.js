import { apiFetch, applyBrandColor, esc, getSlugFromPath } from '/js/api.js';

const slug = getSlugFromPath();
let rest = { name: 'Kesari Cafe', brand_color: '#F26B1D', slug, wifi_note: 'Paper menu is always available.' };

function renderSheet() {
  const base = document.getElementById('base-url-input').value.trim().replace(/\/$/, '');
  const count = Math.min(40, Math.max(1, Number(document.getElementById('tables-count-input').value || 8)));
  const layout = document.getElementById('layout-select').value;
  const grid = document.getElementById('qr-grid');
  grid.classList.toggle('small-test', layout === 'small-test');

  let html = '';
  for (let i = 1; i <= count; i++) {
    const url = `${base}/r/${rest.slug}/table/${i}`;
    const imgSrc = `/api/qr?size=300&data=${encodeURIComponent(url)}`;
    html += `
      <article class="qr-tent">
        <div class="qr-tent-head">
          <h3>${esc(rest.name)}</h3>
          <span>Scan to view menu &amp; order</span>
        </div>
        <div class="qr-tent-body">
          <div class="qr-tent-tbl">TABLE ${i}</div>
          <div class="qr-tent-img"><img src="${imgSrc}" alt="QR Code Table ${i}" /></div>
          <div style="font-size:12px;font-weight:700">No app download needed</div>
          <div class="qr-tent-foot">${esc(rest.wifi_note || 'Paper menu is always available.')}</div>
        </div>
      </article>`;
  }
  grid.innerHTML = html;
}

async function init() {
  const [info, menu] = await Promise.all([
    apiFetch('/api/info'),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`),
  ]);
  rest = menu.restaurant;
  applyBrandColor(rest.brand_color);
  document.getElementById('qr-brand').textContent = rest.name;
  document.getElementById('qr-dot').textContent = rest.name.charAt(0).toUpperCase();
  document.getElementById('base-url-input').value = info.primaryBaseUrl;
  document.getElementById('tables-count-input').value = menu.tables.length || 8;
  renderSheet();
}

document.getElementById('regen-btn').onclick = renderSheet;
document.getElementById('layout-select').onchange = renderSheet;
init();
