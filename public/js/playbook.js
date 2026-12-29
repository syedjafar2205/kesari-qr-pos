import { apiFetch, applyBrandColor, esc, getSlugFromPath, inr } from '/js/api.js';

const slug = getSlugFromPath();

const SECTIONS = [
  {
    title: 'Step 2: Before You Show It to Anyone (p.8)',
    prefix: 's2',
    items: [
      'Default passwords and keys are changed',
      'A database backup runs every night',
      'You have restored that backup once, to be sure',
      'Your install steps are written down',
    ],
  },
  {
    title: 'Step 6: Test Like a Guest — All 10 Checks (p.15)',
    prefix: 's6',
    items: [
      'Scan on mobile data, not on Wi-Fi',
      'Try one Android phone and one iPhone',
      'Order, then add one more dish',
      'Order from two tables in the same minute',
      'Scan a QR printed small, from arm’s length',
      'Every kitchen ticket shows the right table',
      'Hide a dish that ran out, then check the menu',
      'Mark an order ready, then paid',
      'Day’s total matches what you ordered',
      'Restart the server and check nothing is lost',
    ],
  },
  {
    title: 'Step 9: Go Live on a Quiet Day (p.21)',
    prefix: 's9',
    items: [
      'Day before: Owner has checked every price',
      'Day before: QR stands are printed and on the tables',
      'Day before: Staff have placed ten practice orders',
      'On the day: You are in the restaurant for first service',
      'On the day: Start with a few tables, then open the rest',
      'On the day: The paper menu stays on the table',
      'Week after: Call the owner every day',
      'Week after: Fix the three things staff complain about most',
      'Week after: If they are happy, ask for a referral',
    ],
  },
  {
    title: 'Step 10: Care Every Month (p.22)',
    prefix: 's10',
    items: [
      'Every week: Check backups & make menu/price edits',
      'Every month: Update software on a test copy first',
      'Every month: Send owner the one-page monthly report',
      'Every quarter: Sit with owner, suggest 1 upgrade & review fee',
    ],
  },
];

let checkState = {};

function renderChecklists() {
  const root = document.getElementById('checklists-root');
  let total = 0;
  let done = 0;
  root.innerHTML = SECTIONS.map((sec) => {
    const itemsHtml = sec.items
      .map((label, idx) => {
        const key = `${sec.prefix}_${idx}`;
        const checked = Boolean(checkState[key]);
        total++;
        if (checked) done++;
        return `<label class="chk-item ${checked ? 'done' : ''}"><input type="checkbox" data-key="${key}" ${checked ? 'checked' : ''} /><span>${esc(label)}</span></label>`;
      })
      .join('');
    return `<section class="card"><h3 style="margin:0">${esc(sec.title)}</h3><div class="chk-list">${itemsHtml}</div></section>`;
  }).join('');

  document.getElementById('chk-progress').textContent = `${done} / ${total} checks complete`;
  root.querySelectorAll('input[data-key]').forEach((inp) => {
    inp.onchange = async () => {
      const key = inp.dataset.key;
      checkState[key] = inp.checked;
      renderChecklists();
      await apiFetch(`/api/r/${encodeURIComponent(slug)}/checklists`, {
        method: 'PATCH',
        body: { item_key: key, checked: inp.checked },
      });
    };
  });
}

function updateCalc() {
  const setups = Number(document.getElementById('c-setups').value) || 0;
  const setupFee = Number(document.getElementById('c-setup-fee').value) || 0;
  const careCount = Number(document.getElementById('c-care-count').value) || 0;
  const careFee = Number(document.getElementById('c-care-fee').value) || 0;
  const server = Number(document.getElementById('c-server').value) || 0;
  const print = Number(document.getElementById('c-print').value) || 0;
  const travel = Number(document.getElementById('c-travel').value) || 0;
  const taxPct = Number(document.getElementById('c-tax').value) || 0;

  const setupRev = setups * setupFee;
  const mrr = careCount * careFee;
  const grossFirstMonth = setupRev + mrr;
  const costs = server + print + travel;
  const preTax = grossFirstMonth - costs;
  const tax = preTax > 0 ? Math.round((preTax * taxPct) / 100) : 0;
  const net = preTax - tax;

  document.getElementById('r-setup').textContent = inr(setupRev);
  document.getElementById('r-mrr').textContent = `${inr(mrr)} / mo`;
  document.getElementById('r-net').textContent = inr(net);
}

['c-setups', 'c-setup-fee', 'c-care-count', 'c-care-fee', 'c-server', 'c-print', 'c-travel', 'c-tax'].forEach((id) => {
  document.getElementById(id).oninput = updateCalc;
});

async function init() {
  updateCalc();
  const [menu, chk] = await Promise.all([
    apiFetch(`/api/r/${encodeURIComponent(slug)}/menu`),
    apiFetch(`/api/r/${encodeURIComponent(slug)}/checklists`),
  ]);
  applyBrandColor(menu.restaurant.brand_color);
  document.getElementById('pb-brand').textContent = menu.restaurant.name;
  document.getElementById('pb-dot').textContent = menu.restaurant.name.charAt(0).toUpperCase();
  checkState = chk.state || {};
  renderChecklists();
}
init();
