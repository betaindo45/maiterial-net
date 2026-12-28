#!/usr/bin/env bash
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root: sudo bash deploy/install-vps.sh yourname.my.id" >&2
  exit 1
fi

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  read -r -p "Enter your domain (for example, maiterial.my.id): " DOMAIN
fi

DOMAIN="$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]' | xargs)"
if [[ ! "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]]; then
  echo "Invalid domain name: ${DOMAIN}" >&2
  exit 1
fi

REPO_URL="https://github.com/betaindo45/maiterial-net.git"
APP_DIR="/home/maiterial/app"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Installing base packages and UFW firewall"
apt-get update -y
apt-get install -y git curl ca-certificates gnupg ufw
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# Prevent OOM during npm run build on 1 GB RAM VPS instances
TOTAL_MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
if [[ "$TOTAL_MEM_MB" -lt 1800 ]] && ! swapon --show | grep -q '/swapfile'; then
  echo "==> Adding 2 GB swapfile (detected ${TOTAL_MEM_MB} MB RAM)"
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed -E 's/^v([0-9]+).*/\1/')" -lt 20 ]]; then
  echo "==> Installing Node.js 22 LTS"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null 2>&1; then
  echo "==> Installing Caddy"
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

if ! id -u maiterial >/dev/null 2>&1; then
  useradd --system --create-home --shell /bin/bash maiterial
fi

if [[ ! -d "${APP_DIR}/.git" ]]; then
  echo "==> Cloning repository to ${APP_DIR}"
  sudo -u maiterial git clone "$REPO_URL" "$APP_DIR"
else
  echo "==> Updating existing checkout in ${APP_DIR}"
  sudo -u maiterial git -C "$APP_DIR" fetch --tags --force origin
fi

LATEST_TAG="$(
  curl -fsSL --max-time 15 \
    -H "Accept: application/vnd.github+json" \
    -H "User-Agent: maiterial-net-updater" \
    "https://api.github.com/repos/betaindo45/maiterial-net/releases/latest" \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0, 'utf8')); process.stdout.write(String(d.tag_name || ''));" || true
)"

if [[ "$LATEST_TAG" =~ ^v\.?[0-9]+\.[0-9]+(\.[0-9]+)?([-.][0-9A-Za-z._-]+)?$ ]]; then
  echo "==> Checking out latest release ${LATEST_TAG}"
  sudo -u maiterial git -C "$APP_DIR" checkout --force "refs/tags/${LATEST_TAG}"
  printf '%s\n' "$LATEST_TAG" > /home/maiterial/.deployed-release
  chown maiterial:maiterial /home/maiterial/.deployed-release
fi

echo "==> Building application"
sudo -u maiterial bash -lc "cd '$APP_DIR' && npm ci && npm run build"

echo "==> Writing /etc/maiterial-net.env"
cat <<EOF > /etc/maiterial-net.env
NODE_ENV=production
HOST=127.0.0.1
PORT=3001
TRUST_PROXY=1
ALLOWED_ORIGINS=https://${DOMAIN}
EOF
chown root:maiterial /etc/maiterial-net.env
chmod 640 /etc/maiterial-net.env

echo "==> Installing systemd units and auto-updater"
install -m 644 "${SCRIPT_DIR}/maiterial-net.service" /etc/systemd/system/maiterial-net.service
install -m 755 "${SCRIPT_DIR}/maiterial-auto-update.sh" /usr/local/bin/maiterial-auto-update.sh
install -m 644 "${SCRIPT_DIR}/maiterial-auto-update.service" /etc/systemd/system/maiterial-auto-update.service
install -m 644 "${SCRIPT_DIR}/maiterial-auto-update.timer" /etc/systemd/system/maiterial-auto-update.timer

echo "==> Configuring Caddy for https://${DOMAIN}"
cat <<EOF > /etc/caddy/Caddyfile
${DOMAIN} {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3001
}
EOF

systemctl daemon-reload
systemctl enable maiterial-net
systemctl restart maiterial-net
systemctl enable --now caddy
systemctl reload caddy || systemctl restart caddy
systemctl enable --now maiterial-auto-update.timer

echo "==> Verifying local health check"
sleep 2
curl -fsS http://127.0.0.1:3001/api/health
echo ""
echo "Done. Visit https://${DOMAIN} once DNS resolves to this server."
echo "Auto-update timer status: systemctl list-timers maiterial-auto-update.timer"
