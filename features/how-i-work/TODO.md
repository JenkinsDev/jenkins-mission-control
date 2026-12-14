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
- [x] Skills audit: refined plan-and-grill, feature-development-flow (+ close-out),
      scrutinize-implementation, module-docs, theory-testing. Dropped
      long-term-memory, code-analysis-and-change-planning,
      team-logic-dissemination, react-native-design-implementation
- [x] Disabled the 5 enhanced-development-plugins plugins
- [x] Removed the 5 personal sub-agents in ~/.claude/agents (Aug 2025)
- [x] Claude skill listing: removed 23 Cloudflare skills, duplicate RevenueCat
      and frontend-design; RevenueCat now per-project; Amplitude and Figma stay global
- [x] OpenCode duplicate skill folders: harmless, OpenCode de-duplicates by
      name (48 unique via `opencode api GET /api/skill`)
- [x] hc template: deepseek-flash (extras/hc-templates/, model pinned via
      OPENCODE_CONFIG_CONTENT + --standalone; the shared service ignores the env pin)
- [ ] More hc templates as roles settle
- [ ] herdr-app AGENTS.local.md
- [ ] Herdr TUI hook in ~/.claude/settings.json is a no-op in the app: keep or drop
- [ ] docs/: explain this setup (INDEX, how install works, skillshare quirks)
- [ ] Empty ~/.claude/CLAUDE.md (last step)
