#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  deploy.sh  —  Build frontend, copy to backend/static, create deployable zip
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
FRONTEND="$ROOT/frontend"
STATIC="$ROOT/backend/static"
ZIP_NAME="quant-terminal-deploy.zip"

echo "▶  Building frontend…"
cd "$FRONTEND"
npm install --silent
npm run build

echo "▶  Copying dist → backend/static…"
rm -rf "$STATIC"
mkdir -p "$STATIC"
cp -r "$FRONTEND/dist/"* "$STATIC/"

echo "▶  Creating $ZIP_NAME…"
cd "$ROOT"
zip -r "$ZIP_NAME" backend/ docker-compose.yml \
    --exclude "backend/__pycache__/*" \
    --exclude "backend/*.pyc" \
    --exclude "backend/.env"

echo ""
echo "✓  Done — $ROOT/$ZIP_NAME"
echo ""
echo "Deploy instructions:"
echo "  1. Unzip on your server:  unzip $ZIP_NAME"
echo "  2. cd backend"
echo "  3. cp .env.example .env && nano .env   # adjust settings"
echo "  4. pip install -r requirements.txt"
echo "  5. python main.py"
echo ""
echo "  Or with Docker:"
echo "  docker compose up -d"
