# Zavlo Technologies — Multi-Tenant Restaurant Automation Platform

Zero external npm dependencies. Built on **Node.js 22+**, native **SQLite (`node:sqlite`)**, **Server-Sent Events (SSE)** for real-time sync, and a pure-JS **ISO/IEC 18004 QR Code SVG encoder**. Run dozens of white-labeled restaurants from one server, with clean URLs (`/:slug`), optional subdomain routing (`<restaurant>.yourdomain.com`), a **Super Admin portal** (`/superadmin`), and full docs in [`docs/zavlo/`](./docs/zavlo/LAUNCH-PLAN.md).

## Quick Start (1 Command)

```bash
SUPER_ADMIN_EMAIL=admin@zavlo.local SUPER_ADMIN_PASSWORD=your-strong-password npm run start
```
(Or double-click **`start.bat`** on Windows.)

Then open:
- **Landing Hub / Demo Launcher:** `http://localhost:3000/`
- **Zavlo Super Admin (Register Restaurants):** `http://localhost:3000/superadmin`
- **Guest Phone Menu (Table 7):** `http://localhost:3000/kesari-cafe/table/7`
- **Owner & Counter Dashboard:** `http://localhost:3000/kesari-cafe/dashboard` *(login required)*
- **Kitchen Display Screen (KDS):** `http://localhost:3000/kesari-cafe/kitchen` *(login required)*
- **Pickup TV Board:** `http://localhost:3000/kesari-cafe/display` *(login required)*
- **Print-Ready Table QRs:** `http://localhost:3000/kesari-cafe/qr` *(owner login required)*
- **Agency Playbook & ROI Calculator:** `http://localhost:3000/playbook`
- **Privacy & Data Policy:** `http://localhost:3000/privacy`

*(Other demo showcases: `/ember-and-bun`, `/nizams-biryani`. Legacy routes `/admin`, `/kitchen`, `/qr-print`, `/table/7` still redirect or work for the default restaurant.)*

## Demo Credentials
- **Owner (full dashboard + QR Codes + Settings):** `owner@kesaricafe.demo` / `kesari123`
- **Staff / Cashier (Tables, Orders, Kitchen, TV Board — no QR Codes):** `kitchen@kesaricafe.demo` / `staff123`

> **Before going live:** Real restaurants created via `/superadmin` or `npm run onboard` get unique strong passwords automatically. Change demo passwords in **Dashboard → Settings & Brand**.

## Verify Critical Path (Automated Smoke Test)
```bash
npm run test:smoke
```
Tests security allowlists, redirect validation, PKCE helpers, GPS Haversine math, SQLite `UNIQUE` constraints, daily rotating QR tokens, WAL jobs, auth guards, cross-tenant `403` isolation, and optimistic locking (`version` `409` conflicts).

## What's Included
1. **Waiter-free Table QR Menu** — Mobile-first, no app download, bilingual toggle, veg filter, search, custom dish photos, and ISO/IEC 18004 pure-black QR SVGs.
2. **Real-time Kitchen Display (KDS) & TV Board** — SSE tickets, station routing, elapsed timers, Recall, and pickup token screen.
3. **Guest Status, Call Waiter & Request Bill** — Live `Received → Cooking → Ready → Served` tracker and multi-round running table bill.
4. **Direct UPI & Counter Settlement** — Dynamic `upi://pay` QR pre-filled with unpaid total, duplicate UTR protection (`409`), GST split (CGST + SGST), Cash/Card/UPI settlement.
5. **Owner Workspace & Role Separation** — Persistent sidebar workspace with in-place Full Screen toggle, live KPIs, menu CRUD, stock alerts, bookings/waitlist, CSV export, and staff account management.
6. **Hardened Security & Data Integrity** — Login guards on all internal routes, strict tenant isolation, field-level allowlists, step-up password confirmation before changing UPI ID or API secrets, `UNIQUE` constraints against double bookings/payment refs, and optimistic locking (`version`).
7. **WhatsApp-Only Layer** — Official **Meta WhatsApp Business Cloud API** sender, safe `wa.me` trigger links, outbound webhooks, and Demo Simulator mode.
8. **Fair Reviews & Explicit Opt-In** — Star rating with unchecked-by-default WhatsApp consent checkbox enforced server-side.

## Settings & What Only the Owner Can Provide
Copy `.env.example` to `.env` for production deployments (never commit `.env`).

| Needed Item | Why It's Needed | Current State Without It |
|---|---|---|
| `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` | Log in to `/superadmin` to register restaurants | Required in production |
| **Meta WhatsApp Cloud API keys** (`WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN`) | Live automated WhatsApp messages to owners/guests | Runs in safe Demo Simulator + `wa.me` links |
| **Razorpay keys** (optional: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) | Optional online card/netbanking gateway | Direct 0%-fee UPI QR + Counter pay work fully |
| **Custom domain + VPS** (`PLATFORM_DOMAIN`, `docker-compose.yml`, `Caddyfile`) | `<restaurant>.yourdomain.com` subdomains, HTTPS, persistent disk | Runs locally or on Render free demo tier |

> **Honest limits:** On free Render hosting, the server sleeps when idle and ephemeral storage resets on redeploy. Use a persistent VPS with Docker + Caddy and nightly backups before onboarding paying restaurants.

## Production Deploy (HTTPS via Docker + Caddy)
1. Point your domain (or wildcard `*.yourdomain.com`) to your VPS IP.
2. Edit `Caddyfile` with your domain name.
3. Run:
   ```bash
   docker compose up -d --build
   ```

## Nightly SQLite Backup & Restore Verification
```bash
npm run backup
npm run restore
```
Example cron entry (runs every night at 2:00 AM):
```cron
0 2 * * * cd /path/to/kesari-qr-pos && /usr/bin/node scripts/backup.js >> /var/log/qr-backup.log 2>&1
```
