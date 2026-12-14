#!/usr/bin/env bash
# skillshare writes absolute paths when it saves its config. Rewrite
# "$HOME/" to "~/" so the tracked file works for any username.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
f="$REPO/config/skillshare.yaml"
sed -i.tmp "s#$HOME/#~/#g" "$f" && rm -f "$f.tmp"
