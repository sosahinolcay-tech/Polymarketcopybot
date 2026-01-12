#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/polymarket-copy-trading-bot"
LOG_DIR="${APP_DIR}/logs"

mkdir -p "${LOG_DIR}"
cd "${APP_DIR}"

# shellcheck disable=SC1091
if [[ -f ".env" ]]; then
  set -a
  source .env
  set +a
fi

npm run build

nohup node dist/index.js >> "${LOG_DIR}/nohup.out" 2>&1 &
echo "Started polymarket-copy-trading-bot with PID $!"

