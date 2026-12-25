#!/bin/sh
# Rebuilds index.html and exports ../checkpoints/halo-checkpoint.png at 3200x2000.
set -e
cd "$(dirname "$0")"
python3 build.py
google-chrome-stable --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
  --user-data-dir="$(mktemp -d)" --force-device-scale-factor=2 --window-size=1600,1000 \
  --virtual-time-budget=3000 --screenshot="$PWD/../checkpoints/halo-checkpoint.png" "file://$PWD/index.html" 2>/dev/null
