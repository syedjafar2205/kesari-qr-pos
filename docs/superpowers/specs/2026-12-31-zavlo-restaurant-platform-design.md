# Zavlo Technologies — Restaurant Automation Platform Design

**Company:** Zavlo Technologies (**Zavlo**)  
**Target:** Supply QR Ordering, KDS, UPI/GST Billing & WhatsApp Automation to **20 restaurants** in one town  
**Base Codebase:** `kesari-qr-pos` (Node.js 22+, native `node:sqlite`, SSE, zero external npm dependencies)

---

## 1. Intent & Why

Turn the existing `kesari-qr-pos` POC/sales kit into **Zavlo Technologies'** repeatable, multi-restaurant product that a solo founder can pitch at **₹0 upfront cost**, deploy for real paying outlets on a single low-cost VPS, and maintain reliably for up to **20–50 local restaurants**.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Keep a **single codebase and single database architecture** serving all 20 restaurants with clean multi-tenant isolation.
- Enable **fast, repeatable onboarding** of a new restaurant (tenant creation, tables, UPI ID, GST, menu import, strong owner/staff credentials) in under 1 hour.
- Make **production deployments safe** (no default demo passwords active in production, secrets in `.env`, backups verified and retained).
- Support **official Meta WhatsApp Business API templates** for business-initiated messages (daily summary, review request) while keeping a free `wa.me`/demo fallback for pilots.
- Provide a **Zavlo launch & maintenance kit** (1-page service agreement template, privacy policy template, onboarding checklist, VPS go-live & maintenance SOP).

### Non-Goals
- Rewriting the database to PostgreSQL or microservices right now (SQLite WAL comfortably handles 20–50 small local restaurants on one VPS).
- Building a native mobile app (the web QR menu + PWA handles guests, kitchen, and owner screens).
- Collecting restaurant money through Zavlo's own bank account (each restaurant uses its own UPI ID and/or Razorpay account).

### Anti-Goals (Would count as failure)
- Running a live paying restaurant on Render Free (sleeps during dinner rush and wipes `/tmp/kesari-data` on restart).
- Forking separate Git repos per restaurant (makes maintenance impossible at 20 outlets).
- Using unofficial WhatsApp bulk-sender apps that risk banning a restaurant's number.

---

## 3. Current State & Constraints

**Already built in `kesari-qr-pos`:**
- Zero-dependency Node.js 22+ server with `node:sqlite` (WAL mode, foreign keys, busy timeout).
- Multi-restaurant schema (`restaurants` table with slug, branding, GST, UPI, Razorpay, WhatsApp, webhooks).
- QR menu, Kitchen Display (KDS) with station routing, live SSE order status, waiter calls, running table bills.
- Owner dashboard, CSV export, print-ready table QRs (`/qr-print`), agency playbook (`/playbook`).
- Security foundations: `scrypt` password hashing, `timingSafeEqual`, login rate limiting, secret stripping in `publicRestaurant()`.
- Ops foundations: `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `scripts/backup.js` (`VACUUM INTO`), `scripts/restore.js` (integrity check).

**Gaps to close for 20 paying restaurants:**
1. Render free config (`DATA_DIR=/tmp/kesari-data`) is demo-only, not persistent.
2. Default passwords (`kesari123` / `staff123`) need to be clearly blocked/rotated on real production onboarding.
3. Creating a new restaurant with a real menu requires a fast CLI/script + CSV menu importer.
4. `lib/whatsapp.js` only sends `type: 'text'` messages; Meta requires approved `type: 'template'` messages outside the 24-hour customer window.
5. `scripts/backup.js` has no retention cleanup or off-site upload hook.
6. Product/ops docs are branded as "Kesari Cafe" POC rather than **Zavlo Technologies** with a client-ready service agreement, privacy policy, and 20-restaurant maintenance SOP.

---

## 4. Approaches Considered

| Approach | Summary | Trade-off | Decision |
|---|---|---|---|
| **A. Harden `kesari-qr-pos` on one VPS (SQLite)** | Keep zero-dependency Node + SQLite + Docker/Caddy; add onboarding, prod security, WA templates, backup retention & Zavlo launch kit. | Fastest to launch, ~₹500–₹900/mo total infra for all 20 restaurants (~₹25–₹45/outlet). Migrate to Postgres only past ~50–100 busy outlets. | **Selected** |
| **B. Rewrite to Managed Postgres (Neon/Supabase) + Render** | Convert `lib/db.js` to Postgres for persistent free-tier DB. | Render Free still sleeps (30–60s cold starts during dinner rush) and slows launch for no gain at 20 outlets. | Rejected |
| **C. Local Mini-PC per Restaurant** | Run `node server.js` locally on each outlet's Wi-Fi. | ₹0 hosting, but guests must join restaurant Wi-Fi and updating/supporting 20 separate boxes across town doesn't scale. | Rejected |

---

## 5. Planned Changes (My Calls, Adjustable Before Building)

1. **Zavlo Branding Layer (non-destructive)**
   - Add Zavlo Technologies company name/footer metadata for the platform/hub/playbook/docs while keeping each restaurant's **white-label** name, logo, and color intact on guest/kitchen screens.
2. **Fast Restaurant Onboarding CLI (`scripts/onboard-restaurant.js`)**
   - Creates a new restaurant tenant (name, slug, table count, UPI ID, GSTIN, owner email + auto-generated strong password, staff email + password) and optionally imports a menu from CSV (`category,name,name_local,price,is_veg,station,description`).
   - Prints a ready-to-share welcome sheet (Menu URL, KDS URL, Owner URL, credentials).
3. **Production Security Guardrails**
   - Ensure production mode (`NODE_ENV=production` + non-demo flag) enforces strong passwords, warns on any remaining `is_default_password` accounts, and documents `.env` setup clearly.
   - Keep Render Free explicitly marked as demo/pitch environment.
4. **WhatsApp-Only Strategy (`lib/whatsapp.js`)**
   - Strictly WhatsApp-only (no Telegram, no unofficial OpenWA for guest or main business numbers).
   - **₹0 Mode 1:** Generate 1-tap `wa.me` pre-filled click-to-chat links (GST bill, review/Google link, closing daily summary).
   - **₹0 Mode 2:** Support guest-initiated official Meta Cloud API replies inside the 24-hour service window (e.g., "Get Bill on WhatsApp" button sends a trigger code; server auto-replies with bill + review link).
   - **Paid Mode 3:** Support optional Meta-approved `type: 'template'` payloads for outbound `daily_summary` and `review_request` (billed directly to the restaurant's Meta account).
5. **Backup Retention & Off-Site Ready Hook (`scripts/backup.js`)**
   - Keep last `N` backups (default 14 days) so disk never fills up.
   - Support an optional post-backup shell hook or documented `rclone` step for free off-site backup (e.g., Cloudflare R2 / Backblaze B2 / Google Drive).
6. **Zavlo 20-Restaurant Launch & Maintenance Kit (`docs/zavlo/`)**
   - `onboarding-checklist.md` — 1-hour setup SOP for each restaurant
   - `maintenance-sop.md` — daily/weekly/monthly ops, updates, uptime monitoring (`/api/health`), backup verification
   - `service-agreement-template.md` — simple 1-page agreement template (not legal advice; customize/review before signing)
   - `privacy-policy-template.md` — covers opt-in WhatsApp numbers & order data
   - `vps-deploy-guide.md` — step-by-step Docker + Caddy + cron deployment once Restaurant #1 signs

---

## 6. Left to the Founder (Not Automatable)

- Creating accounts in your name (GitHub, hosting VPS, Meta WhatsApp Business, Razorpay if a client wants online card/UPI checkout).
- Buying a domain (~₹700–₹900/yr, e.g. `zavlo.in` or similar) and a VPS (~₹500–₹900/mo) **after** the first paying restaurant covers the cost.
- Printing table QR stands and recommending a budget Android tablet for KDS.
- Pitching, onboarding, and collecting payment from your first 20 restaurants (plus business/GST registration once revenue starts).
