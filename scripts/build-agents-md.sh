#!/usr/bin/env bash
# Concatenate extras/rules/*.md into build/AGENTS.md for agents that read one file
# (Codex, OpenCode, Antigravity). Claude gets extras/rules/ as a folder instead.
# Frontmatter is stripped: it is Claude-specific (e.g. paths:) and the
# single-file agents would show it as text.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
out="$REPO/build/AGENTS.md"
mkdir -p "$REPO/build"
{
  echo "<!-- Generated from jenkins-mission-control/extras/rules/*.md. Edit there, then run install.sh. -->"
  for f in "$REPO"/extras/rules/*.md; do
    [ -e "$f" ] || continue
    echo
    awk 'NR==1 && /^---$/ {fm=1; next} fm && /^---$/ {fm=0; next} !fm' "$f"
  done
} > "$out.tmp"
mv "$out.tmp" "$out"
echo "built $out from $(ls "$REPO"/extras/rules/*.md 2>/dev/null | wc -l | tr -d ' ') rule file(s)"
