#!/usr/bin/env bash
# One-command start (macOS/Linux). Needs Python 3.10+. Node is only needed if you want to rebuild the UI.
set -e
cd "$(dirname "$0")/backend"
if [ ! -d .venv ]; then echo "Creating virtualenv..."; python3 -m venv .venv; fi
. .venv/bin/activate
pip install -q -r requirements.txt
if [ ! -f ../frontend/dist/index.html ]; then
  if command -v npm >/dev/null; then echo "Building frontend..."; (cd ../frontend && npm install --no-audit --no-fund && npm run build);
  else echo "frontend/dist is missing and npm is not installed. Install Node 18+ or use the prebuilt zip."; exit 1; fi
fi
echo ""; echo "  SentinelX AI  ->  http://localhost:8000"; echo "  Login: analyst@sentinelx.demo / Sentinel#2026"; echo ""
python run.py
