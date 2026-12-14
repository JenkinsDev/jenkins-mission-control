#!/usr/bin/env bash
# Makes Herdr pick up edits to our linked layouts and mods. Herdr doesn't see
# changes behind a link: relinking a layout sends it a file event, and switching
# layouts away and back restarts the shown layout's mods.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
for f in "$REPO"/extras/herdr-app/layouts/*.json; do
  dest="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/layouts/$(basename "$f")"
  ln -sfn "$f" "$dest.reload-tmp" && mv -f "$dest.reload-tmp" "$dest"
done
shown="$(herdr-app status | python3 -c 'import json,sys; print(json.load(sys.stdin)["layout"])')"
other=main; [ "$shown" = main ] && other=workspace
herdr-app do layout.switch "{\"name\":\"$other\"}" >/dev/null
herdr-app do layout.switch "{\"name\":\"$shown\"}" >/dev/null
echo "reloaded $shown"
