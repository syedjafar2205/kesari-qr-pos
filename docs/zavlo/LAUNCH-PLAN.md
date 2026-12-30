# Zavlo Technologies — Complete Plan to Reach 20 Restaurants

**Company:** Zavlo Technologies (**Zavlo**)  
**Product Base:** `kesari-qr-pos` (single codebase, multi-restaurant)  
**Target:** First **20 paying restaurants** in your town  
**Starting Budget:** **₹0** until Restaurant #1 pays your setup fee  
**Messaging Channel:** **WhatsApp-only** (1-tap `wa.me` + Official Meta Cloud API; no unofficial ban-risk tools for guests)

---

## Phase 1: Make the Product "Zavlo-Ready" (Days 1–3 · ₹0)

Update the existing `kesari-qr-pos` repo — **do not rewrite from scratch**:

1. **Zavlo Branding (Platform Level Only)**
   - Show **Zavlo Technologies** on the hub launcher, `/playbook`, and legal/onboarding docs.
   - Keep every restaurant **white-labeled** (their own name, logo, and brand color on guest menu & kitchen display).
2. **Production Security Guardrails**
   - Rotate/block default demo passwords (`kesari123` / `staff123`) in production.
   - Keep all secrets (`RAZORPAY_*`, `WA_ACCESS_TOKEN`, `OWNER_INITIAL_PASSWORD`) in `.env` — never in Git.
3. **Fast Tenant Onboarding CLI (`scripts/onboard-restaurant.js`)**
   - One command creates a new restaurant: name, slug, table count, UPI ID, GSTIN, owner email + auto-generated strong password, staff email + password.
   - Support **CSV menu import** (`category,name,name_local,price,is_veg,station,description`) so onboarding takes < 1 hour.
4. **WhatsApp-Only ₹0 + Official Flow (`lib/whatsapp.js`)**
   - Add **1-tap `wa.me` links** for bill sharing, Google Review / feedback links, and daily summaries (₹0 forever, zero ban risk).
   - Add **guest-initiated reply flow** ("Get Bill on WhatsApp" button -> opens WhatsApp -> guest sends trigger -> Meta Cloud API replies inside the 24h free window).
   - Add **Meta `type: 'template'` support** for restaurants that later enable paid outbound daily summaries or review requests.
5. **Backup Retention & Off-Site Hook (`scripts/backup.js`)**
   - Keep the last 14 nightly backups automatically so disk never fills up.
   - Add an off-site copy step (e.g., `rclone` to free Cloudflare R2 / Backblaze B2 / Google Drive).
6. **Zavlo Client & Ops Docs (`docs/zavlo/`)**
   - `onboarding-checklist.md` — repeatable 1-hour restaurant setup
   - `maintenance-sop.md` — daily/weekly/monthly ops checklist
   - `service-agreement-template.md` — simple 1-page agreement (review legally before signing)
   - `privacy-policy-template.md` — guest phone opt-in & order data policy
   - `vps-deploy-guide.md` — exact Docker + Caddy + cron steps

---

## Phase 2: Pitch & Win Your First 2 Pilot Restaurants (Days 4–10 · ₹0)

- **Demo link:** Keep `kesari-qr-pos.onrender.com` (Render Free) **strictly as your live sales demo**.
- **Payments:** Use the built-in **Direct UPI Intent QR** (`upi://pay?...`) — 0% fee, no Razorpay KYC needed.
- **Target list:** Walk into 15–20 local dine-in cafes, biryani houses, and family restaurants with heavy dinner/weekend rush and slow billing.
- **Offer:** *"Free 14-day pilot on 5–10 tables. No app download for guests. Direct UPI to your bank. If you love it, stay on our simple monthly plan."*
- **Hardware:** Print laminated paper QR tent cards for pilot tables (generated from `/qr-print`) — tiny cost, or ask the restaurant to print them from your PDF.
- **Rule:** Never run a live paying restaurant on Render Free (it sleeps when idle and wipes `/tmp/kesari-data`).

---

## Phase 3: Go Live on Production Infra (When Restaurant #1 Pays)

Pay for your entire first year of basics from **Restaurant #1's setup fee**:

| Item | Cost (approx.) | Covers |
|---|---|---|
| Domain (e.g., `zavlo.in` or `zavlotech.in`) | ₹700–₹900 / year | All 20 restaurants (`zavlo.in/r/<slug>`) |
| 1 VPS (1–2 vCPU, 2 GB RAM, Ubuntu) | ₹500–₹900 / month | All 20–50 restaurants on **one** Docker + Caddy server |
| SSL / HTTPS | **₹0** | Automatic via `Caddyfile` |
| Uptime Monitoring | **₹0** | UptimeRobot / Better Stack pinging `/api/health` every 1 min |
| Off-site Backups | **₹0** | Cloudflare R2 / Backblaze B2 free tier |

**Effective infra cost at 20 restaurants:** ~**₹25–₹45 per restaurant/month**.

---

## Phase 4: Suggested Pricing to Reach 20 Restaurants

*(Adjust to your town's market — keep it simple and transparent)*

- **One-Time Setup Fee:** ₹2,000–₹5,000 (menu entry, table QR design/setup, staff training)
- **Starter Plan (₹0 WhatsApp cost):** ₹999–₹1,499 / month per outlet  
  *Includes:* QR Menu, Kitchen Display (KDS), Live Status, Waiter Calls, Direct UPI Intent QR, GST Billing, Owner Dashboard, 1-tap `wa.me` bill/review links.
- **Pro Plan (Auto WhatsApp):** ₹1,999–₹2,999 / month per outlet + Meta API charges paid **directly** by the restaurant.  
  *Includes:* Everything in Starter + Official Meta WhatsApp Cloud API automated alerts/templates + priority support + custom branding/printer setup.

**Math at 20 restaurants (even on Starter at ₹1,200/mo):**
- Monthly recurring revenue: **₹24,000/month**
- Server + domain cost: **~₹800/month**
- Gross software margin: **~95%+**

---

## Phase 5: How to Maintain All 20 Restaurants Solo

### Daily (5 minutes)
- Check uptime alert notifications (silent = everything healthy).
- Answer restaurant WhatsApp support requests (prioritize peak lunch 12:30–3 PM & dinner 7:30–11 PM).

### Weekly (20 minutes)
- Check server disk space & RAM (`df -h`, `free -m`).
- Verify nightly SQLite backup files exist & uploaded off-site.
- Log any feature requests or bugs as GitHub Issues (fix once, deploy to all 20).

### Monthly (30 minutes)
- Run `node scripts/restore.js` on a test copy to prove backups actually restore cleanly.
- Send invoices / collect monthly subscriptions (set a single billing date, e.g., 1st–5th of each month).
- Ask happy restaurant owners for **1 referral** to another restaurant owner in town.

### Deploying Updates Safely
1. Test changes on your **Render demo** first.
2. Deploy to production VPS **after closing hours (e.g., 2 AM)**:
   `git pull && docker compose up -d --build`
3. Run a quick backup right before any database schema update.

---

## Phase 6: After 20 Restaurants (Next Level)

- Register Zavlo Technologies formally (Proprietorship / LLP / Pvt Ltd) and GST as revenue grows.
- Hire 1 part-time onboarding/support helper in your town once support takes >2 hours/day.
- Plan **SQLite -> PostgreSQL** migration only when you approach ~50–100 busy outlets or need multiple servers.
