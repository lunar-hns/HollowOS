#!/usr/bin/env bash
# Gera todos os ícones (PWA + Android) a partir dos SVGs em brand/.
# Requer rsvg-convert (pacote librsvg). Rode da raiz: bash scripts/build-icons.sh
set -euo pipefail
cd "$(dirname "$0")/.."

B=brand
r() { rsvg-convert -w "$2" -h "$2" "$B/$1" -o "$3"; }

# PWA / web
r icon-rounded.svg 192 www/icons/icon-192.png
r icon-rounded.svg 512 www/icons/icon-512.png
r icon-full.svg    512 www/icons/icon-maskable-512.png
r icon-full.svg    180 www/icons/apple-touch-icon.png

# Android: ícone legado (48dp) e primeiro/segundo plano do adaptativo (108dp)
for d in mdpi:1 hdpi:1.5 xhdpi:2 xxhdpi:3 xxxhdpi:4; do
  name=${d%%:*}; s=${d##*:}
  dir=android-res/mipmap-$name
  mkdir -p "$dir"
  px=$(awk "BEGIN{print int(48*$s)}")
  fg=$(awk "BEGIN{print int(108*$s)}")
  r icon-rounded.svg        "$px" "$dir/ic_launcher.png"
  r icon-circle.svg         "$px" "$dir/ic_launcher_round.png"
  r adaptive-foreground.svg "$fg" "$dir/ic_launcher_foreground.png"
  r adaptive-background.svg "$fg" "$dir/ic_launcher_background.png"
done

echo "Ícones gerados."
