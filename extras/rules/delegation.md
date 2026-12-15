# Delegation

Delegates do the grunt work. I own the result. Use the delegating skill for
how to launch and steer them with hc.

## Agents and models
It depends on the job. The user usually asks for agents and steers the
model; follow their steer. Defaults until they say otherwise: cheap
delegates (DeepSeek V4.1 Flash via OpenCode Go, or Sonnet) for cleanly split
grunt work, Opus when the job needs judgement, Antigravity with Gemini when
it's available. Never use OpenRouter (`openrouter/*`). Delegates never start
sub-agents.

## Every brief says
- no git writes; I commit,
- no production commands: no live deploys, consoles, migrations, data
  changes, or anything with live credentials,
- run only the tests for the files you changed and their direct callers.

## Owning the result
- Review every diff against the plan and the reference.
- Rerun their tests myself. Never relay a delegate's pass counts as fact.
- Fix gaps myself or with a focused follow-up brief.
- Close each delegate's terminal once its work is accepted. None is left
  open when I report.
- Filter review findings before acting. Fix what can really break (wrong
  money, crashes, double counting, abuse, data loss) and what makes docs or
  tests untrue. Drop checks that restate an existing guarantee, speculative
  optimisation, and anything the reference deliberately doesn't do. Never
  forward a reviewer's list unfiltered.

Production steps are mine to run, with the user's approval.
