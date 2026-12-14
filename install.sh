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

# link <target> <source>: back up whatever is at target, then symlink it.
link() {
  local target="$1" source="$2"
  mkdir -p "$(dirname "$target")"
  if [ -L "$target" ] && [ "$(readlink "$target")" = "$source" ]; then return; fi
  if [ -e "$target" ] || [ -L "$target" ]; then
    mv "$target" "$target.bak-$STAMP"
    echo "backed up $target -> $target.bak-$STAMP"
  fi
  ln -s "$source" "$target"
  echo "linked $target"
}

command -v skillshare >/dev/null || brew install skillshare
link "$HOME/.config/skillshare/config.yaml" "$REPO/config/skillshare.yaml"
git -C "$REPO" config core.hooksPath .githooks

"$REPO/scripts/normalize-config.sh"
"$REPO/scripts/build-agents-md.sh"
skillshare sync --all -g
