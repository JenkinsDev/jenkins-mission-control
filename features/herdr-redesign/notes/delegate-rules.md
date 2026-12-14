# Rules for delegates building Herdr mods

- Read first: `~/.config/herdr-app/AGENTS.md` (sections "Mods", "A mod",
  "UI", "The herdr module", "Commands"), `~/.config/herdr-app/herdr.d.ts`,
  `~/.config/herdr-app/gpui-kit.d.ts`, and the shipped mods named in your
  brief under `~/.config/herdr-app/mods/` (read-only: never edit them).
- The design is `/private/tmp/claude-501/s/825115233374/scratchpad/herdr-design/herdr-r15.html`
  (open it in a text editor; take sizes and copy from it). Feasibility notes:
  `features/herdr-redesign/notes/feasibility-*.md`. Plan: `PLAN.md`, `BUILD.md`.
- Our mods live in `extras/herdr-app/mods/<name>/` in this repo. Write only
  in the folder(s) your brief gives you. To make Herdr see a new folder:
  `ln -s ~/Code/jenkins-mission-control/extras/herdr-app/mods/<name> ~/.config/herdr-app/mods/<name>`.
  Don't run `install.sh`. Don't edit layouts, `keys.json` or `settings.json`;
  tell the lead what wiring you need.
- Use `theme()` colours. Size system: text 11/12/13/14px, spacing in 4px
  steps, controls 28px high, corners 6 (controls) / 8 (cards) / 12.
  Copy follows the user's writing rules: plain sentences, no em-dashes, no
  decorative glyphs as icons (use the shipped svgs in
  `mods/workspace-chrome/`).
- Check with `herdr-app check <your mod folder>` after every change; it must
  pass. Never call it done without a pass.
- Never use `herdr-app do` and never switch layouts: the lead runs every
  live test in the user's window. `herdr-app status` and reading files are fine.
- No git writes (the lead commits). No production commands. Never print
  tokens, keys or emails.
- Stop and report on any design decision the brief doesn't settle.
- Report with `hc send t7` (the lead, not your own address) when done or stuck: what you built,
  the check output, what the lead must wire or test live.
