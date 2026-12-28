# VPS Deployment (Ubuntu 24.04 + Caddy + Auto-Update)

Deploys Maiterial Net as a single persistent Node.js service behind Caddy with automatic Let's Encrypt HTTPS and a 10-minute `systemd` timer that pulls new GitHub Releases automatically.

## Prerequisites
- Ubuntu 24.04 LTS Cloud VPS (recommended: 2 GB RAM in Singapore or Indonesia, though 1 GB RAM works because `install-vps.sh` adds a 2 GB swapfile automatically).
- Domain (such as `yourname.my.id`) with a DNS `A` record pointing to your VPS public IPv4 address. If you use Cloudflare DNS, keep the record on **DNS only** (gray cloud) so `TRUST_PROXY=1` sees real visitor IPs through Caddy.
- Ports `22`, `80`, and `443` open in your VPS provider's firewall.

## One-Command Install
SSH into the VPS as `root` (or with `sudo`) and run:

```bash
git clone https://github.com/betaindo45/maiterial-net.git /tmp/maiterial-setup
sudo bash /tmp/maiterial-setup/deploy/install-vps.sh yourname.my.id
rm -rf /tmp/maiterial-setup
```

The installer:
1. Installs Node.js 22 LTS, Caddy, and UFW (`22`, `80`, `443`).
2. Creates a non-root `maiterial` user and clones the app to `/home/maiterial/app`.
3. Checks out the latest GitHub Release tag and builds the web bundle.
4. Writes `/etc/maiterial-net.env` (`NODE_ENV=production`, `TRUST_PROXY=1`, `ALLOWED_ORIGINS=https://yourname.my.id`).
5. Enables `maiterial-net.service`, `caddy`, and `maiterial-auto-update.timer`.

## Useful Commands
```bash
# View web server logs
journalctl -u maiterial-net -f

# View auto-updater logs
journalctl -u maiterial-auto-update -n 50

# Trigger a release check manually right now
sudo systemctl start maiterial-auto-update.service

# Check when the next automatic check runs
systemctl list-timers maiterial-auto-update.timer
```
