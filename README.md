# Zavlo Technologies — Multi-Tenant Restaurant Automation Platform

Zero external npm dependencies. Built on **Node.js 22+/26+**, native **SQLite (`node:sqlite`)**, **Server-Sent Events (SSE)** for real-time sync, and a pure-JS **QR Code SVG encoder**. Run dozens of white-labeled restaurants from one server, with instant subdomain routing (`<restaurant>.yourdomain.com`), a **Super Admin portal** (`/superadmin`), and full docs in [`docs/zavlo/`](./docs/zavlo/LAUNCH-PLAN.md).

## Quick Start (1 Command)

```bash
SUPER_ADMIN_EMAIL=admin@zavlo.local SUPER_ADMIN_PASSWORD=your-strong-password node server.js
```
(Or double-click **`start.bat`** on Windows.)

Then open:
- **Zavlo Super Admin (Register Restaurants):** `http://localhost:3000/superadmin`
- **Hub / Demo Launcher:** `http://localhost:3000`
- **Guest Phone Menu (Table 7):** `http://localhost:3000/table/7` *(also prints LAN IP for real phones on Wi-Fi)*
- **Kitchen Display Screen (KDS):** `http://localhost:3000/kitchen`
- **Owner & Counter Dashboard:** `http://localhost:3000/admin`
- **Print-Ready Table QRs:** `http://localhost:3000/qr-print`
- **Agency Playbook, Profit Calc & Checklists:** `http://localhost:3000/playbook`

## Demo Credentials
- **Owner:** `owner@kesaricafe.demo` / `kesari123`
- **Staff / Cashier:** `kitchen@kesaricafe.demo` / `staff123`

> **Before going live:** Real restaurants created via `/superadmin` or `npm run onboard` get unique strong passwords automatically. For the showcase demo accounts, change default passwords in **Dashboard → Settings & Brand**.

## All 8 Playbook Jobs Included
1. **Table QR opens the menu** — Mobile-first, no app download, Hindi/English toggle, veg filter, search, 15 pre-seeded dishes with cohesive illustrations + custom photo upload.
2. **Order reaches kitchen screen** — Real-time SSE tickets, Kitchen / Chai & Bar station routing, live elapsed timers (amber/red alerts), Web Audio chime, Recall.
3. **Guest sees order status** — Live `Received → Cooking → Ready → Served` tracker + multi-round ordering on the same running table bill.
4. **Call waiter & Request bill** — Reason picker (Water / Cutlery / Clean / Help) triggers pulsing alerts on Kitchen & Dashboard.
5. **Pay by UPI or counter** — Dynamic UPI Intent QR pre-filled with exact unpaid total (`upi://pay?...`), GPay/PhonePe/Paytm deep link, "I've Paid via UPI" verification flow, GST bill split (CGST + SGST), Cash/Card/UPI counter settlement.
6. **Dashboard (orders, menu, stock)** — Live ₹ sales KPIs, hourly bar chart, top dishes, payment breakdown, low-stock alerts, full menu CRUD, 1-tap Sold Out toggle, printable GST bills, CSV export, multi-restaurant switcher, white-label branding.
7. **WhatsApp alerts & day summary** — Official **Meta WhatsApp Business Cloud API** sender + automatic closing-time scheduler + outbound signed webhooks (`n8n`/billing) + safe Demo Simulator preview.
8. **Review / feedback request** — Fair star rating (no discounts for stars), optional WhatsApp number with **unchecked-by-default explicit opt-in consent** enforced server-side, consented guest CSV export.

## Production Deploy (HTTPS via Docker + Caddy)
1. Point your domain (e.g. `menu.yourrestaurant.com`) to your VPS IP.
2. Edit `Caddyfile` with your domain name.
3. Run:
   ```bash
   docker compose up -d --build
   ```

## Nightly SQLite Backup & Restore Verification
```bash
node scripts/backup.js
node scripts/restore.js
```
Example cron entry (runs every night at 2:00 AM):
```cron
0 2 * * * cd /path/to/kesari-qr-pos && /usr/bin/node scripts/backup.js >> /var/log/qr-backup.log 2>&1
```

## Connecting Official WhatsApp Business Cloud API
In **Dashboard → Settings & Brand**:
1. Enter the restaurant's **Meta Phone Number ID**, **Permanent Access Token** (stored server-side only, never returned to browsers), and **Owner Alert WhatsApp Phone**.
2. Tick **Enable live Meta WhatsApp API calls** and click **Save All Settings**.
3. Tell the restaurant owner Meta's current conversation pricing first — never use unofficial bulk-sender apps.
