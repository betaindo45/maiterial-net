#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/maiterial/app"
STATE_FILE="/home/maiterial/.deployed-release"
LOCK_FILE="/run/maiterial-auto-update.lock"
REPO="betaindo45/maiterial-net"

# Prevent overlapping timer runs during a slow npm build
exec 9>"$LOCK_FILE"
flock -n 9 || exit 0

LATEST_TAG="$(
  curl -fsSL --max-time 15 \
    -H "Accept: application/vnd.github+json" \
    -H "User-Agent: maiterial-net-updater" \
    "https://api.github.com/repos/${REPO}/releases/latest" \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0, 'utf8')); process.stdout.write(String(d.tag_name || ''));"
)"

if [[ -z "$LATEST_TAG" ]]; then
  exit 0
fi

# Strictly validate tag format before passing it to git
if [[ ! "$LATEST_TAG" =~ ^v\.?[0-9]+\.[0-9]+(\.[0-9]+)?([-.][0-9A-Za-z._-]+)?$ ]]; then
  echo "Rejected unexpected release tag format: ${LATEST_TAG}" >&2
  exit 1
fi

CURRENT_TAG="$(cat "$STATE_FILE" 2>/dev/null || true)"
if [[ "$LATEST_TAG" == "$CURRENT_TAG" ]]; then
  exit 0
fi

PREV_COMMIT="$(sudo -u maiterial git -C "$APP_DIR" rev-parse HEAD 2>/dev/null || true)"
echo "Updating Maiterial Net: ${CURRENT_TAG:-initial} -> ${LATEST_TAG}"

sudo -u maiterial git -C "$APP_DIR" fetch --tags --force origin
sudo -u maiterial git -C "$APP_DIR" checkout --force "refs/tags/${LATEST_TAG}"

if ! sudo -u maiterial bash -lc "cd '$APP_DIR' && npm ci && npm run build" || [[ ! -f "${APP_DIR}/dist/index.html" ]]; then
  echo "Build failed for ${LATEST_TAG}. Keeping live service untouched and rolling back checkout." >&2
  if [[ -n "$PREV_COMMIT" ]]; then
    sudo -u maiterial git -C "$APP_DIR" checkout --force "$PREV_COMMIT" || true
  fi
  exit 1
fi

printf '%s\n' "$LATEST_TAG" > "$STATE_FILE"
chown maiterial:maiterial "$STATE_FILE"
systemctl restart maiterial-net
echo "Deployed ${LATEST_TAG}"
