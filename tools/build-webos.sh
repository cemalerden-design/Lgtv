#!/usr/bin/env bash
# LG webOS paketi (.ipk) üretir ve Homebrew Channel depo dosyalarını (apps.json, manifest.json) günceller.
# Kullanım: tools/build-webos.sh      (gerekli: npm i -g @webos-tools/cli)
set -euo pipefail
cd "$(dirname "$0")/.."
VER=$(node -p "require('./app/appinfo.json').version")
OUT="Bora-IPTV-Player_${VER}.ipk"
TMP=$(mktemp -d)
ares-package app -o "$TMP" >/dev/null
rm -f Bora-IPTV-Player_*.ipk
mv "$TMP"/com.bora.iptvplayer_"${VER}"_all.ipk "$OUT"
node tools/update-repo.js "$VER" "$OUT"
echo "Hazır: $OUT"
