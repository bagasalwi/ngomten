#!/usr/bin/env bash
# Local patches for the self-hosted steel-browser (re-run after reinstalling or updating Steel).
# 1. Mouse "buttons" state: Steel sent buttons=1 on mouse release, which no real mouse does;
#    TikTok's security dialogs ignored those clicks. Pressed = the pressed button, else 0.
set -euo pipefail
STEEL_DIR="${STEEL_DIR:-$HOME/.local/share/mokusocial/steel-browser}"
file="$STEEL_DIR/api/build/plugins/browser-socket/casting.handler.js"
sed -i 's/buttons: event.button === "none" ? 0 : 1,/buttons: event.type === "mousePressed" ? ({ left: 1, right: 2, middle: 4 })[event.button] ?? 0 : 0,/' "$file"
grep -q 'event.type === "mousePressed" ? ({ left: 1' "$file" && echo "steel: mouse buttons patch applied"
