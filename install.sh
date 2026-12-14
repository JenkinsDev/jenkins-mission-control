#!/usr/bin/env bash
# Install jenkins-mission-control on this machine. Safe to re-run: run it
# after every pull or after editing extras/rules/ or skills/.
set -euo pipefail
REPO="$(cd "$(dirname "$0")" && pwd)"
EXPECTED="$HOME/Code/jenkins-mission-control"
STAMP="$(date +%Y%m%d-%H%M%S)"

if [ "$REPO" != "$EXPECTED" ]; then
  echo "This repo must live at $EXPECTED (config/skillshare.yaml points there)." >&2
  exit 1
fi

# link <target> <source>: point target at source. A real file already there
# is backed up (copied) first. The swap is an atomic rename, so apps that
# watch their config folder (Herdr) never see the file missing and never
# recreate a default in its place.
link() {
  local target="$1" source="$2"
  mkdir -p "$(dirname "$target")"
  if [ -L "$target" ] && [ "$(readlink "$target")" = "$source" ]; then return; fi
  if [ -e "$target" ] && [ ! -L "$target" ]; then
    cp -p "$target" "$target.bak-$STAMP"
    echo "backed up $target -> $target.bak-$STAMP"
  fi
  ln -sfn "$source" "$target.link-tmp"
  mv -f "$target.link-tmp" "$target"
  echo "linked $target"
}

command -v skillshare >/dev/null || brew install skillshare
link "$HOME/.config/skillshare/config.yaml" "$REPO/config/skillshare.yaml"
git -C "$REPO" config core.hooksPath .githooks

# Herdr recreates missing config files instantly, and its layouts/ and mods/
# folders also hold Herdr's own files, so link each of ours one by one.
for f in "$REPO"/extras/herdr-app/*; do
  case "$(basename "$f")" in layouts|themes|mods) continue ;; esac
  link "$HOME/.config/herdr-app/$(basename "$f")" "$f"
done
for f in "$REPO"/extras/herdr-app/layouts/*.json "$REPO"/extras/herdr-app/themes/*.json "$REPO"/extras/herdr-app/mods/*/; do
  [ -e "$f" ] || continue
  f="${f%/}"
  link "$HOME/.config/herdr-app/$(basename "$(dirname "$f")")/$(basename "$f")" "$f"
done

"$REPO/scripts/normalize-config.sh"
"$REPO/scripts/build-agents-md.sh"
skillshare sync --all -g
