#!/usr/bin/env bash
# Install jenkins-mission-control on this machine. Safe to re-run: run it
# after every pull or after editing extras/rules/ or skills/.
set -euo pipefail
REPO="$(cd "$(dirname "$0")" && pwd -P)"
STAMP="$(date +%Y%m%d-%H%M%S)"

# The clone can live anywhere. Tracked files (the skillshare config, hd-usage)
# reach it through this one link at the XDG data default. It is a fixed path,
# not $XDG_DATA_HOME, because those files can't expand variables.
SHARE="$HOME/.local/share/jenkins-mission-control"
SKILLSHARE_FILE="${SKILLSHARE_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/skillshare/config.yaml}"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"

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
  # -h (BSD) and -T (GNU) replace a link to a folder instead of moving into it.
  if [ "$(uname)" = Darwin ]; then mv -fh "$target.link-tmp" "$target"
  else mv -fT "$target.link-tmp" "$target"; fi
  echo "linked $target"
}

if [ -e "$SHARE" ] && [ ! -L "$SHARE" ]; then
  echo "$SHARE exists and isn't a link. Move it aside, or clone the repo there." >&2
  exit 1
fi
[ "$REPO" = "$SHARE" ] || link "$SHARE" "$REPO"

# skillshare: Homebrew when it's there (macOS, or Linux if you use it),
# otherwise upstream's install script, which works on any Linux and puts the
# binary in ~/.local/bin without sudo.
export PATH="$HOME/.local/bin:$PATH"
if ! command -v skillshare >/dev/null; then
  if command -v brew >/dev/null; then brew install skillshare
  else curl -fsSL https://raw.githubusercontent.com/runkids/skillshare/main/install.sh | sh
  fi
fi
command -v skillshare >/dev/null || { echo "Couldn't install skillshare. See https://github.com/runkids/skillshare" >&2; exit 1; }
link "$SKILLSHARE_FILE" "$REPO/config/skillshare.yaml"
git -C "$REPO" config core.hooksPath .githooks

# Herdr recreates missing config files instantly, and its layouts/ and mods/
# folders also hold Herdr's own files, so link each of ours one by one.
for f in "$REPO"/extras/herdr-app/*; do
  case "$(basename "$f")" in layouts|themes|mods|keys*.json) continue ;; esac
  link "$HERDR_HOME/$(basename "$f")" "$f"
done
# keys.json uses macOS's Cmd; Linux gets its own file in Herdr's Linux style.
if [ "$(uname)" = Darwin ]; then keys="keys.json"; else keys="keys.linux.json"; fi
link "$HERDR_HOME/keys.json" "$REPO/extras/herdr-app/$keys"
for f in "$REPO"/extras/herdr-app/layouts/*.json "$REPO"/extras/herdr-app/themes/*.json "$REPO"/extras/herdr-app/mods/*/; do
  [ -e "$f" ] || continue
  f="${f%/}"
  link "$HERDR_HOME/$(basename "$(dirname "$f")")/$(basename "$f")" "$f"
done

# The usage meters (hd-usage) run extras/herdr-usage/collect.mjs, which needs its packages.
# The phone bridge also needs its locked packages and a service at login.
if command -v npm >/dev/null; then
  npm install --prefix "$REPO/extras/herdr-usage" --no-audit --no-fund
  # The rest of the setup still works without the bridge.
  { npm ci --prefix "$REPO/extras/bridge" --no-audit --no-fund && "$REPO/extras/bridge/service/install.sh"; } \
    || echo "the phone bridge was not installed; the rest of the setup continues" >&2
else echo "npm not found: install Node 24+ for the bridge and usage meters, then run ./install.sh again" >&2; fi

# Antigravity sets no window title unless a command prints one.
if command -v node >/dev/null; then node "$REPO/scripts/set-agy-title.mjs"; fi

"$REPO/scripts/normalize-config.sh"
"$REPO/scripts/build-agents-md.sh"
skillshare sync --all -g
