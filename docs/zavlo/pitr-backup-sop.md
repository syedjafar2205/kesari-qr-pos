# Zavlo Technologies — Point-in-Time Recovery (PITR) & WAL Archiving SOP

Right-sized for **10 to 20 restaurants** running SQLite WAL on a single VPS.

## 1. Daily Continuous Safety (Already Built)
- SQLite runs in **`PRAGMA journal_mode = WAL`** with `busy_timeout = 5000` and `foreign_keys = ON`.
- `lib/jobs.js` exposes `archiveWalCheckpoint(db)` for clean passive WAL checkpointing.
- `scripts/backup.js` performs online consistent snapshots via **`VACUUM INTO`** (zero downtime, safe during live orders) and automatically prunes old files past `BACKUP_KEEP_COUNT` (default `14`).

## 2. Recommended Cron Schedule (Hourly Snapshot + Off-Site Sync)
For minute/hour-level recovery without Postgres overhead:
```cron
# Every hour: consistent online SQLite snapshot
0 * * * * cd /opt/zavlo && /usr/bin/docker compose exec -T qr-pos node scripts/backup.js >> /var/log/zavlo-backup.log 2>&1

# 5 min later: sync off-site to Cloudflare R2 / Backblaze B2 (free 10 GB)
5 * * * * /usr/bin/rclone copy /opt/zavlo/data/backups r2:zavlo-backups >> /var/log/zavlo-rclone.log 2>&1
```

## 3. Restoring to a Specific Snapshot
```bash
# Always verify integrity first on a temp path
DATA_DIR=/tmp/zavlo-verify node scripts/restore.js /opt/zavlo/data/backups/<chosen-file>.sqlite

# Then restore live (creates .pre-restore safety copy automatically)
docker compose exec qr-pos node scripts/restore.js /data/backups/<chosen-file>.sqlite
docker compose restart qr-pos
```

## 4. When to Upgrade to True Minute-Level Postgres PITR
Once you grow past **~50 busy restaurants**, migrate to **PostgreSQL 17+** with **WAL-G / pgBackRest** continuous WAL shipping to S3/R2 for exact second-level point-in-time recovery.
