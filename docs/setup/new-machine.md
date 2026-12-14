# New machine

1. Clone to exactly `~/Code/jenkins-mission-control`. The skillshare config
   points there, and `install.sh` refuses to run anywhere else.
2. Install the agents you use (Claude Code, Codex, OpenCode, Antigravity)
   and Herdr. Start Herdr once so `~/.config/herdr-app` exists.
3. Run `./install.sh`. It installs skillshare with Homebrew if needed.
   Anything it replaces is backed up next to the original as
   `<file>.bak-<timestamp>`.
4. Set by hand (not managed by the repo):
   - OpenCode: in `~/.config/opencode/opencode.json` set
     `"model": "opencode-go/deepseek-v4.1-flash"` and
     `"disabled_providers": ["openrouter"]`, then run
     `opencode service restart`. Check with
     `opencode models | grep -c '^openrouter/'` (should print 0).
   - Claude Code plugins: RevenueCat is enabled per project
     (`claude plugin enable revenuecat@claude-plugins-official --scope project`).
