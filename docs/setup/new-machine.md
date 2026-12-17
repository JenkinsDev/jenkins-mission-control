# New machine

1. Clone the repo anywhere. `install.sh` links
   `~/.local/share/jenkins-mission-control` to the clone, and the tracked
   files (the skillshare config, `hd-usage`) use that path. If you move the
   clone, run `./install.sh` again to repoint the link. A real folder at
   that path stops the install; clone straight into it if you like.
   - Config goes where each app reads it: skillshare's under
     `$XDG_CONFIG_HOME` (or `$SKILLSHARE_CONFIG`), Herdr's under
     `$HERDR_APP_HOME`, both defaulting to `~/.config`. herdr-core,
     Claude Code, Codex and Antigravity don't read these variables, so their
     paths stay fixed.
2. Install the agents you use (Claude Code, Codex, OpenCode, Antigravity)
   and Herdr. Start Herdr once so `~/.config/herdr-app` exists.
3. Run `./install.sh`. It installs skillshare if needed: with Homebrew when
   present, otherwise with skillshare's own install script (`~/.local/bin`).
   Anything it replaces is backed up next to the original as
   `<file>.bak-<timestamp>`. It also installs the phone bridge as a login
   service when Node 24 or newer is there.
4. Set by hand (not managed by the repo):
   - OpenCode: in `~/.config/opencode/opencode.json` set
     `"model": "opencode-go/deepseek-v4.1-flash"` and
     `"disabled_providers": ["openrouter"]`, then run
     `opencode service restart`. Check with
     `opencode models | grep -c '^openrouter/'` (should print 0).
   - Codex: in `~/.codex/config.toml` add `daemon_auto_start = false`
     under `[features]`. With the daemon on, the Codex TUI runs its commands
     in a shared background server outside Herdr, so they lack
     `HC_TERMINAL_ID` and `hc run` can't link the delegates Codex starts to
     its terminal. If a daemon is already running, stop it with
     `codex app-server daemon stop` once no Codex session needs it.
   - Claude Code plugins: RevenueCat is enabled per project
     (`claude plugin enable revenuecat@claude-plugins-official --scope project`).
