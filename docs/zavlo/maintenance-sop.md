# Zavlo Technologies — Maintenance SOP (20 Restaurants)

## Daily (5 minutes)
- [ ] Check **UptimeRobot / Better Stack** alerts for `/api/health` (if quiet, the server is healthy).
- [ ] Reply to any restaurant WhatsApp support messages (prioritize peak lunch 12:30–3:00 PM & dinner 7:30–11:00 PM).

## Weekly (20 minutes)
- [ ] SSH into VPS and check disk & memory:
  ```bash
  df -h
  free -m
  docker compose ps
  ```
- [ ] Confirm nightly SQLite backups exist in `data/backups/` and off-site storage.
- [ ] Check recent logs for errors:
  ```bash
  docker compose logs --tail=100 qr-pos
  ```
- [ ] Log recurring bugs or feature requests in GitHub Issues (fix once, deploy to all 20 outlets).

## Monthly (30 minutes)
- [ ] **Test a backup restore** (never skip this — an untested backup isn't a backup):
  ```bash
  DATA_DIR=/tmp/zavlo-restore-test node scripts/restore.js ./data/backups/<latest>.sqlite
  rm -rf /tmp/zavlo-restore-test
  ```
- [ ] Send monthly invoices / collect subscriptions (use one fixed billing window, e.g., 1st–5th).
- [ ] Review disk usage for uploaded dish photos (`public/images/uploads/`).
- [ ] Message 3 happy restaurant owners to ask for **1 referral** each.

## Safe Production Update Steps (Always After Closing Hours, e.g., 2 AM)
1. Test the change on your **Render demo** first.
2. Back up the live database:
   ```bash
   docker compose exec qr-pos node scripts/backup.js
   ```
3. Pull and rebuild:
   ```bash
   git pull
   docker compose up -d --build
   ```
4. Check `https://<your-domain>/api/health` returns `200 OK`.
