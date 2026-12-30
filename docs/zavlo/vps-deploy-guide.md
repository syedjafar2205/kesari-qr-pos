# Zavlo Technologies — Production VPS Go-Live Guide

**Rule:** Keep Render Free (`kesari-qr-pos.onrender.com`) **for sales demos only**. Move paying restaurants onto a single VPS once Restaurant #1 pays your setup fee.

## 1. Minimum Server (Handles 20–50 Local Restaurants)
- **OS:** Ubuntu 22.04 / 24.04 LTS
- **Size:** 1–2 vCPU, 2 GB RAM, 25–40 GB SSD (~₹500–₹900/mo on Hetzner, DigitalOcean, or AWS Lightsail)
- **Domain:** Point an `A` record (e.g., `app.zavlo.in`) to your VPS IP.

## 2. First-Time Server Setup
```bash
# Install Docker & Compose
curl -fsSL https://get.docker.com | sh

# Clone your repo
git clone https://github.com/syedjafar2205/kesari-qr-pos.git /opt/zavlo
cd /opt/zavlo

# Create production .env (never commit this file!)
cp .env.example .env
nano .env
```
Set `PUBLIC_BASE_URL=https://app.zavlo.in`, a strong `OWNER_INITIAL_PASSWORD`, and `BACKUP_KEEP_COUNT=14`.

## 3. Configure HTTPS Domain in `Caddyfile`
Replace `menu.yourdomain.com` with `app.zavlo.in`. Caddy automatically issues and renews free Let's Encrypt SSL.

## 4. Start the Server
```bash
docker compose up -d --build
docker compose ps
curl https://app.zavlo.in/api/health
```

## 5. Enable Nightly SQLite Backups (2:00 AM Daily)
Run `crontab -e` and add:
```cron
0 2 * * * cd /opt/zavlo && /usr/bin/docker compose exec -T qr-pos node scripts/backup.js >> /var/log/zavlo-backup.log 2>&1
```

## 6. Off-Site Backup Copy (Free Tier)
Install `rclone` (`apt install rclone`) and sync `/opt/zavlo/data/backups` to **Cloudflare R2** (10 GB free), **Backblaze B2** (10 GB free), or **Google Drive**:
```cron
15 2 * * * /usr/bin/rclone copy /opt/zavlo/data/backups r2:zavlo-backups >> /var/log/zavlo-rclone.log 2>&1
```

## 7. Free Uptime Monitoring
Create a free monitor on **UptimeRobot** or **Better Stack**:
- URL: `https://app.zavlo.in/api/health`
- Interval: 1–5 minutes
- Alert: Email / WhatsApp notification if down.
