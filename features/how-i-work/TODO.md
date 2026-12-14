# How I work: TODO

- [x] Repo, skillshare config, install.sh, AGENTS.md build
- [x] Remove Pilot and claude-kit
- [x] Rule: done
- [x] Rule: delegation
- [x] OpenCode default model → opencode-go/deepseek-v4.1-flash (this machine only; set by hand on others)
- [x] OpenCode: `"disabled_providers": ["openrouter"]` in opencode.json, then
      `opencode service restart` (0 OpenRouter models listed after; deprecated key but works in v2.5.1)
- [x] Rules: ask-first, building, design, safety, writing
- [x] Rule: planning (+ docs split)
- [x] Split: procedures moved to skills (design-exploration, product-copy,
      delegating); always-on rules ≈2.1K tokens
- [ ] planning.md names plan-and-grill and feature-development-flow, which only
      Claude has (old plugin) until the refined versions land in skills/
- [ ] Skills audit: refine plan-and-grill, feature-development-flow,
      scrutinize-implementation (+ add build step); review the rest
- [ ] Disable old team plugins once refined skills are in
- [ ] Claude skill listing over budget (~3.7K vs ~2K tokens): Cloudflare skills
- [ ] OpenCode sees duplicate skill folders (skillshare doctor)
- [x] hc template: deepseek-flash (extras/hc-templates/, model pinned via
      OPENCODE_CONFIG_CONTENT + --standalone; the shared service ignores the env pin)
- [ ] More hc templates as roles settle
- [ ] herdr-app AGENTS.local.md
- [ ] Herdr TUI hook in ~/.claude/settings.json is a no-op in the app: keep or drop
- [ ] docs/: explain this setup (INDEX, how install works, skillshare quirks)
- [ ] Empty ~/.claude/CLAUDE.md (last step)
