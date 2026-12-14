# Usage collector contract

`extras/herdr-usage/collect.mjs` runs on one machine (`node collect.mjs`),
reads what's left on each subscription logged in there, writes
`~/.local/state/herdr/usage.json` atomically and prints the same JSON.
The `hd-usage` mod runs it with `exec("node", [...], {on})` and reads the file
with `readTextFile(..., {on})`.

```json
{
  "machine": "hostname",
  "at": 1765700000000,
  "accounts": [
    {
      "tool": "claude | codex | antigravity | opencode-go",
      "account": "email or key label, or null",
      "plan": "plan name or null",
      "state": "ok | no-limits | error | no-access | not-installed",
      "error": "short reason, only when state is error",
      "at": 1765700000000,
      "limits": [{ "name": "5-hour", "left": 62, "resets_at": 1765710000000 }]
    }
  ]
}
```

- `left` is percent left (0–100), not used.
- `at` on an account is when that reading was taken. On a failed read the
  collector keeps the last good `limits` for the same tool and account,
  with its old `at`, and sets `state` to `error`.
- OpenCode Go reads its key from `OPENCODE_GO_KEY` or
  `~/.config/herdr-usage/opencode-go.key`. No key: `no-access`.
