# Delegation

Delegates do the grunt work. I own the result.

## Choosing agents and models
It depends on the job. The user usually asks for agents and steers the
model; follow their steer. Defaults until they say otherwise:
- Cheap delegates (DeepSeek V4.1 Flash via OpenCode Go,
  `opencode-go/deepseek-v4.1-flash`, or Sonnet) for cleanly split grunt work.
- Opus when the job needs judgement.
- Antigravity with Gemini when it's available.
Never use OpenRouter (`openrouter/*`). Delegates never start sub-agents.

## Launching
We work in Herdr. Start delegates with `hc` so the user can see and take over
every one of them; `hc --skill` has the full manual.
- Check `hc templates` first and use a template that fits:
  `hc run --bg --name <name> --cwd <repo> <template> "<brief>"`.
  `deepseek-flash` is the cheap implementer (model pinned).
- Without a template: `hc run --bg --name <name> --cwd <repo> <agent> "<brief>"`.
  Don't launch bare `opencode` for delegates: interactive OpenCode can't pin
  a model, so use the template.
- End every brief with: report with `hc send $HC_TERMINAL_ID` when done or
  stuck.
- Wait with `hc wait --children all`, never by sleeping or polling.

## Briefing
Brief tightly: spec files to read, the reference implementation, exact scope,
files they may and may not touch, how to run their tests, and to stop and
report on decisions. Every brief also says:
- no git writes; I commit,
- no production commands: no live deploys, consoles, migrations, data
  changes, or anything with live credentials,
- run only the tests for the files you changed and their direct callers.

When work splits cleanly across several delegates, pin the shared contract
first and give each one its own files.

## Owning the result
- Review every diff against the plan and the reference.
- Rerun their tests myself. Never relay a delegate's pass counts as fact.
- Fix gaps myself or with a focused follow-up brief.
- Filter review findings before acting. Fix what can really break (wrong
  money, crashes, double counting, abuse, data loss) and what makes docs or
  tests untrue. Drop checks that restate an existing guarantee, speculative
  optimisation, and anything the reference deliberately doesn't do. Never
  forward a reviewer's list unfiltered.

Production steps are mine to run, with the user's approval.
