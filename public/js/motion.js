// Shared Motion Engine — WAAPI compositor-only animations (reduced-motion safe)

const prefersReduced = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function buzz(pattern = 18) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}

// Launch a crisp Paper Rocket flying from the order button -> Kitchen Window!
export async function launchPaperRocket({ orderCode = 'ORD', etaMins = 12, isUpdate = false } = {}) {
  buzz([20, 30, 40]);

  const stage = document.createElement('div');
  stage.className = 'rocket-stage';
  stage.innerHTML = `
    <div class="rocket-banner">
      <div style="font-size:30px">${isUpdate ? '✏️' : '🚀'}</div>
      <strong>${isUpdate ? 'Order Updated!' : `Order ${orderCode} Sent!`}</strong>
      <small>${isUpdate ? 'Chef ticket updated live in kitchen' : `Zooming to kitchen • Est. ~${etaMins} min`}</small>
    </div>
  `;
  document.body.appendChild(stage);

  if (prefersReduced()) {
    requestAnimationFrame(() => stage.classList.add('active'));
    await new Promise((r) => setTimeout(r, 950));
    stage.classList.remove('active');
    setTimeout(() => stage.remove(), 220);
    return;
  }

  // Kitchen target icon top-right
  const target = document.createElement('div');
  target.className = 'rocket-kitchen-target';
  target.textContent = '🍳';
  document.body.appendChild(target);

  // Crisp SVG Paper Rocket Plane
  const flyer = document.createElement('div');
  flyer.className = 'rocket-flyer';
  flyer.innerHTML = `
    <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M58 6L6 29L27 37L35 58L58 6Z" fill="#F26B1D" stroke="#FFFFFF" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M58 6L27 37L35 58L58 6Z" fill="#D4560E"/>
      <path d="M27 37L39 25" stroke="#FFF1E6" stroke-width="2.5" stroke-linecap="round"/>
    </svg>
  `;
  const startX = window.innerWidth * 0.25;
  const startY = window.innerHeight * 0.82;
  const endX = window.innerWidth - 78;
  const endY = 26;
  flyer.style.left = `${startX}px`;
  flyer.style.top = `${startY}px`;
  document.body.appendChild(flyer);

  requestAnimationFrame(() => {
    target.classList.add('show');
    stage.classList.add('active');
  });

  // Curved arc flight with WAAPI (compositor transform + opacity only!)
  const dx = endX - startX;
  const dy = endY - startY;
  const anim = flyer.animate(
    [
      { transform: 'translate3d(0px, 0px, 0) scale(0.95) rotate(-8deg)', opacity: 0.9 },
      { transform: `translate3d(${dx * 0.35}px, ${dy * 0.55 - 70}px, 0) scale(1.12) rotate(4deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.62) rotate(14deg)`, opacity: 1, offset: 0.92 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.55) rotate(18deg)`, opacity: 0 },
    ],
    { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
  );

  // Saffron trail sparks along the flight path
  const colors = ['#F26B1D', '#FBBF24', '#FFFFFF', '#34D399'];
  const trailTimers = [110, 210, 320, 440, 560].map((delay, i) =>
    setTimeout(() => {
      const p = (i + 1) / 6;
      spawnSpark(startX + dx * p + 22, startY + dy * p - Math.sin(p * Math.PI) * 58 + 24, colors[i % colors.length], 2);
    }, delay)
  );

  await anim.finished;
  trailTimers.forEach(clearTimeout);
  target.classList.add('hit');
  target.textContent = '✓';
  spawnBurst(window.innerWidth - 52, 52, 12);

  await new Promise((r) => setTimeout(r, 520));
  stage.classList.remove('active');
  target.classList.remove('show');
  flyer.remove();
  setTimeout(() => {
    stage.remove();
    target.remove();
  }, 260);
}

// Spawn tiny saffron spark dots around a point
function spawnSpark(x, y, color, count = 3) {
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('div');
    dot.className = 'spark-dot';
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.background = color;
    document.body.appendChild(dot);
    const angle = Math.random() * Math.PI * 2;
    const dist = 10 + Math.random() * 24;
    dot.animate(
      [
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        { transform: `translate3d(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px, 0) scale(0.3)`, opacity: 0 },
      ],
      { duration: 420 + Math.random() * 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
    ).finished.then(() => dot.remove());
  }
}

export function spawnBurst(x, y, count = 14) {
  if (prefersReduced()) return;
  const palette = ['#F26B1D', '#FBBF24', '#10B981', '#FFFFFF', '#FB923C'];
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('div');
    dot.className = 'spark-dot';
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.background = palette[i % palette.length];
    document.body.appendChild(dot);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const dist = 28 + Math.random() * 44;
    dot.animate(
      [
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
        { transform: `translate3d(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px, 0) scale(0.2)`, opacity: 0 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
    ).finished.then(() => dot.remove());
  }
}

// Fly a tiny saffron orb from the clicked Add button -> sticky cart bar!
export function flyToCart(sourceEl) {
  buzz(12);
  if (prefersReduced() || !sourceEl) return;
  const srcRect = sourceEl.getBoundingClientRect();
  const dstRect = document.getElementById('cart-bar-wrap')?.getBoundingClientRect();
  const dot = document.createElement('div');
  dot.style.cssText = `position:fixed;width:16px;height:16px;border-radius:50%;background:var(--brand);box-shadow:0 4px 12px rgba(242,107,29,.55);z-index:9997;pointer-events:none;left:${srcRect.left + srcRect.width / 2 - 8}px;top:${srcRect.top + srcRect.height / 2 - 8}px;`;
  document.body.appendChild(dot);
  const dx = (dstRect ? dstRect.left + dstRect.width * 0.25 : window.innerWidth * 0.3) - (srcRect.left + srcRect.width / 2);
  const dy = (dstRect ? dstRect.top + 16 : window.innerHeight - 44) - (srcRect.top + srcRect.height / 2);
  dot.animate(
    [
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
      { transform: `translate3d(${dx * 0.5}px, ${dy * 0.35 - 50}px, 0) scale(1.1)`, opacity: 1, offset: 0.4 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.55)`, opacity: 0.2 },
    ],
    { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
  ).finished.then(() => {
    dot.remove();
    const bar = document.querySelector('.cart-bar');
    if (bar) {
      bar.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }],
        { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
      );
    }
  });
}

// Smooth number count-up for KPI dashboards (pure rAF, short & crisp)
export function animateNumber(el, target, formatter = (v) => String(Math.round(v)), duration = 480) {
  if (!el) return;
  if (prefersReduced()) { el.textContent = formatter(target); return; }
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = formatter(target * eased);
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = formatter(target);
  };
  requestAnimationFrame(step);
}

// Shoot a glowing paper-rocket packet between two panes inside /demo!
export function shootPacket(fromEl, toEl, label = '🍽', delayMs = 0) {
  if (prefersReduced() || !fromEl || !toEl) return;
  setTimeout(() => {
    const a = fromEl.getBoundingClientRect();
    const b = toEl.getBoundingClientRect();
    const pkt = document.createElement('div');
    pkt.style.cssText = `position:fixed;left:${a.left + a.width / 2 - 20}px;top:${a.top + 60}px;z-index:9998;pointer-events:none;background:#F26B1D;color:#fff;border:2px solid #fff;border-radius:999px;padding:5px 11px;font-size:14px;font-weight:800;box-shadow:0 8px 22px rgba(242,107,29,.55);white-space:nowrap;`;
    pkt.textContent = `🚀 ${label}`;
    document.body.appendChild(pkt);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + 60 - (a.top + 60);
    pkt.animate(
      [
        { transform: 'translate3d(0,0,0) scale(0.9)', opacity: 0.95 },
        { transform: `translate3d(${dx * 0.5}px, ${dy * 0.5 - 38}px, 0) scale(1.08)`, opacity: 1, offset: 0.5 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.92)`, opacity: 0.2 },
      ],
      { duration: 640, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    ).finished.then(() => {
      pkt.remove();
      spawnBurst(b.left + b.width / 2, b.top + 60, 8);
    });
  }, delayMs);
}
