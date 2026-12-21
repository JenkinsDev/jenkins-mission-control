# Delegate models

Scores read on 2026-12-16. Check the sources again before relying on them
later.

| Template | Pick it for |
|---|---|
| `gemini-neon` | Hard coding, debugging and multi-step work. The default Gemini pick |
| `gemini-helium` | Well-specified everyday work: unit tests, boilerplate, refactors, docs, lookups. Replaces `gemini-hydrogen` |
| `gemini-carbon` | A second opinion on a hard problem, very long context, security review |
| `gemini-hydrogen` | Older fast Gemini pick; use `gemini-helium` instead |
| `opus` | Work that needs judgement, and web interfaces |
| `sonnet` | Small diagnose-and-fix work, code judged as it is built, running tests for other agents |
| `deepseek-flash` | The cheapest grunt work |

## Overall ranking
Artificial Analysis Intelligence Index v5.0.2. Each row is the model's highest
listed effort, so this ranks ceilings. The Gemini templates run at High.

| Model and effort | Index | Cost per task | Minutes per task |
|---|---|---|---|
| Claude Fable 5.2 Max | 65 | $26.54 | 42.0 |
| GPT-6.3 Astra Max | 64 | $6.13 | 12.3 |
| **Gemini 4 Neon XHigh** | 62 | $6.44 | 20.8 |
| **Gemini 4 Carbon High** | 60 | $7.76 | 26.2 |
| Claude Opus 5.5 Max | 59 | $10.04 | 25.6 |
| GPT-6.2 Sol Max | 57 | $1.01 | 9.9 |
| Claude Sonnet 5.5 Max | 55 | $10.02 | 32.0 |
| **Gemini 4 Hydrogen XHigh** | 54 | $3.16 | 12.9 |
| GPT-6.1 Terra Max | 51 | $0.96 | 16.1 |
| DeepSeek V4.1 Flash Max | 41 | $0.86 | 15.1 |
| Claude Haiku 5.5 Max | 37 | $1.87 | 14.9 |

## The three Geminis
Neon and Hydrogen at XHigh, Carbon at High, except the row marked High.

| | Neon | Carbon | Hydrogen |
|---|---|---|---|
| Index at High, as the templates run | 60 | 60 | 51 |
| Minutes per task at High | 11.7 | 26.2 | 7.3 |
| Terminal-Bench 4.1 | 65.2% | 66.2% | 55.1% |
| FrontierCode 2.0 | 44.4% | 40.6% | 39.0% |
| Knowledge accuracy (AA-Omniscience) | 60.5% | 58.3% | 50.5% |
| Non-hallucination rate (AA-Omniscience) | 85.6% | 88.6% | 91.5% |
| Arena WebDev, 2026-12-15 | 1,758 | 1,758 | not in the top 15 |
| API price per 1M tokens, in / out | $3 / $15 | $4 / $20 | $1.50 / $7.50 |

Google released **Gemini Helium** on 2026-12-18 to replace Gemini 4 Hydrogen
for everyday coding and parallel subagent work at the same $1.50 / $7.50 per 1M
API token price, with fewer output tokens and lower latency. It scores 55 at
XHigh on Artificial Analysis Intelligence Index v5.1, which succeeded the v5.0.2
snapshot above.

For comparison, Arena WebDev puts Opus 5.5 at 1,818 and Sonnet 5.5 at 1,771.

In Antigravity all Gemini models share one Gemini quota. `agy usage` shows what
is left. Google doesn't publish how much of it each model uses.

## Sources
- https://artificialanalysis.ai/leaderboards/models
- https://artificialanalysis.ai/models/gemini-4-neon, and the same for
  `gemini-4-carbon` and `gemini-4-hydrogen`
- https://arena.ai/leaderboard/code/webdev
- https://antigravity.google/docs/models
- https://deepmind.google/models/model-cards/
