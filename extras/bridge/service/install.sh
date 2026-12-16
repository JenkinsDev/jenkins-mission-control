#!/usr/bin/env bash
# Install the bridge as a login service for this user: a LaunchAgent on macOS,
# a systemd user unit on Linux. Safe to run again. Serving over Tailscale is a
# separate step the user runs.
set -euo pipefail
# Bash 5.2 treats & in ${var//pattern/value} as the match unless turned off.
if shopt -q patsub_replacement 2>/dev/null; then shopt -u patsub_replacement; fi

SERVICE_DIR="$(cd "$(dirname "$0")" && pwd -P)"
BRIDGE_DIR="$(cd "$SERVICE_DIR/.." && pwd -P)"
BRIDGE="$BRIDGE_DIR/bridge.mjs"
NODE="$(command -v node || true)"

if [ -z "$NODE" ]; then
  echo "node not found: install Node 24+ for the bridge, then run ./install.sh again" >&2
  exit 1
fi
NODE_MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 24 ]; then
  echo "Node 24+ is needed for the bridge (found $("$NODE" -v))" >&2
  exit 1
fi

# The service has a small PATH; keep the one used to install so agent
# commands and tailscale are found the same way as in a terminal.
SERVICE_PATH="$(dirname "$NODE"):$PATH"

xml_escape() {
  local value="$1"
  value="${value//&/&amp;}"
  value="${value//</&lt;}"
  value="${value//>/&gt;}"
  printf '%s' "$value"
}

systemd_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//%/%%}"
  printf '%s' "$value"
}

render() {
  local template="$1" content
  content="$(<"$template")"
  shift
  while [ "$#" -gt 0 ]; do
    content="${content//$1/$2}"
    shift 2
  done
  printf '%s\n' "$content"
}

write_atomic() {
  local target="$1" tmp
  tmp="${target}.tmp-$$"
  cat >"$tmp"
  mv -f "$tmp" "$target"
}

install_macos() {
  local label="com.jenkins.mission-control.bridge"
  local plist="$HOME/Library/LaunchAgents/$label.plist"
  local logs="$HOME/Library/Logs/mission-control"
  local domain="gui/$(id -u)"
  mkdir -p "$(dirname "$plist")" "$logs"
  render "$SERVICE_DIR/launchd.plist.in" \
    @NODE@ "$(xml_escape "$NODE")" \
    @BRIDGE@ "$(xml_escape "$BRIDGE")" \
    @WORKDIR@ "$(xml_escape "$BRIDGE_DIR")" \
    @PATH@ "$(xml_escape "$SERVICE_PATH")" \
    @STDOUT@ "$(xml_escape "$logs/bridge.log")" \
    @STDERR@ "$(xml_escape "$logs/bridge.err.log")" \
    | write_atomic "$plist"
  if launchctl print "$domain/$label" >/dev/null 2>&1; then
    launchctl bootout "$domain/$label" || true
    for ((i = 0; i < 25; i++)); do
      launchctl print "$domain/$label" >/dev/null 2>&1 || break
      sleep 0.1
    done
  fi
  launchctl enable "$domain/$label" 2>/dev/null || true
  launchctl bootstrap "$domain" "$plist"
  echo "installed bridge service $plist"
}

install_linux() {
  local unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  local unit="$unit_dir/mc-bridge.service"
  if ! command -v systemctl >/dev/null; then
    echo "systemctl not found: can't start the bridge service" >&2
    exit 1
  fi
  mkdir -p "$unit_dir"
  render "$SERVICE_DIR/systemd.service.in" \
    @NODE@ "$(systemd_escape "$NODE")" \
    @BRIDGE@ "$(systemd_escape "$BRIDGE")" \
    @WORKDIR@ "$(systemd_escape "$BRIDGE_DIR")" \
    @PATH@ "$(systemd_escape "$SERVICE_PATH")" \
    | write_atomic "$unit"
  systemctl --user daemon-reload
  systemctl --user enable mc-bridge.service
  systemctl --user restart mc-bridge.service
  echo "installed bridge service $unit"
}

case "$(uname -s)" in
  Darwin) install_macos ;;
  Linux) install_linux ;;
  *) echo "unsupported platform $(uname -s): install the bridge service by hand" >&2; exit 1 ;;
esac
