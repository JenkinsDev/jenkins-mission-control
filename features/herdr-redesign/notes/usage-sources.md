# Usage sources we allow

Rule from the user: never call a private or undocumented endpoint, and never
reuse a tool's stored login token. Both risk an account ban. Sources come
from the T3 Code study (`t3code-*.md`) and the earlier research
(`usage-*.md`); the lines marked verified were checked on this Mac or in
T3 Code's source.

| Tool | What's left | Which account | Kind |
|---|---|---|---|
| Claude Code | Claude Agent SDK `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET` (T3 Code, `ClaudeProvider.ts:641`, verified) | SDK init `account` (email, plan) | Vendor SDK, method marked experimental (accepted by the user) |
| Codex | `codex app-server` JSON-RPC `account/rateLimits/read` (T3 Code, `CodexProvider.ts:716`, verified) | `account/read` (email, plan, workspace) | Vendor protocol |
| Antigravity | `agy usage --json`, `command.data.groups[].buckets[]` (verified here) | `agy login --status` (verified here) | Tool CLI |
| OpenCode Go | `GET https://opencode.ai/inference/go/v1/usage` with a Go API key the user creates (documented at opencode.ai/docs/go, verified) | Key label set by the user | Documented public API |

## What we don't copy from T3 Code
- Claude reset credits: stored OAuth token against `api.anthropic.com/api/oauth/usage` and `reset_rate_limits`.
- OpenCode: reading `auth.json` or `opencode.db` credentials, and the `/zen/go/v1/usage` path.
- OpenCode 2's `/api/experimental/usage/limits`.
- Antigravity: copying the auth file to a temp home and reading `id_token_email`.
- Cursor and Grok Build dashboard RPC, and CLIProxyAPI hubs.

## What we do copy
- Account key: tool + email, else tool + credential fingerprint, else per machine.
- Same account on several machines: one meter, newest reading wins, all machines listed.
- Refresh about every 5 minutes, on opening the usage view, and from live
  session events (Claude `rate_limit_event`, Codex `account/rateLimits/updated`).
- Keep the last good reading on failure, but only for the same account.
- Separate "no subscription limits", "could not read" and "access not granted".
- Add what T3 Code lacks: show each reading's age.
