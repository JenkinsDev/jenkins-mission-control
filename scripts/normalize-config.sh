#!/usr/bin/env bash
# skillshare writes absolute paths when it saves its config. Rewrite the
# clone's real path to the stable link install.sh makes, then "$HOME/" to
# "~/", so the tracked file works for any clone location and username.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd -P)"
f="$REPO/config/skillshare.yaml"
sed -i.tmp -e "s#$REPO/#$HOME/.local/share/jenkins-mission-control/#g" -e "s#$HOME/#~/#g" "$f" && rm -f "$f.tmp"
