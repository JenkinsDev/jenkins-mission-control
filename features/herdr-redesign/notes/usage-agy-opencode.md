# Remaining subscription quota research: agy, OpenCode Go, Grok CLI

Researched 2026-12-14 on this Mac (agy 1.5.30, opencode 2.5.1, grok 0.2.3).
Local verification is marked `[local]`; web/source claims have URLs.

## Summary

| Source | Live remaining quota? | Source of truth | Account identity | Main gap |
| --- | --- | --- | --- | --- |
| Antigravity (`agy`) | Yes | `agy usage --json`, fresh backend call | `agy login --status` prints signed-in account | Usage JSON has no account id or plan tier; one shared machine login |
| OpenCode Go | Yes, over HTTP | `GET .../go/v1/usage` returns percent used for 3 windows | SQLite `credential` metadata has email/accountID/orgName | Local install holds OAuth tokens, docs ask for a Go API key; acceptance of OAuth token unverified |
| Grok Build (`grok`) | Not via CLI subcommand | `_x.ai/billing` ACP extension, backed by CLI proxy `/billing?format=credits` | `~/.grok/auth.json` has email/user_id/team_id/principal_type | Installed CLI has no usage command; local auth is expired, so no live quota |

## 1. Antigravity (`agy`)

### Quota data
- `[local]` `agy usage --json` exits 0 and returns live structured data. Top level keys: `conversation_id`, `status`, `response`, `duration_seconds`, `num_turns`, `usage`, `command`.
- `[local]` `response` is tab-separated text rows (group, limit name, percentage, reset); `command` is `{name:"usage", data:{description, groups}}`. Prefer `command.data`.
- `[local]` Each group: `{name, description?, buckets:[...]}`. Each bucket: `{id, name, window, remaining_fraction, reset_time?, description?}`.
- `[local]` Observed buckets: Gemini group `gemini-weekly`, `gemini-5h`; Claude/GPT group `3p-weekly`, `3p-5h`. `window` is `"weekly"` or `"5h"`. `remaining_fraction` is 0..1 (1 = full quota left; multiplied by 100 for display). `reset_time` is ISO 8601 UTC and was absent on full 100% third-party buckets.
- `[local]` Model groups: Gemini Models lists Gemini 4 Neon/Carbon/Hydrogen and Orchestrators; Claude and GPT lists Claude Opus/Sonnet. The response `description` says models in a group share a weekly limit and a 5-hour limit, quota is consumed proportional to token cost, weekly is tied to tier, 5-hour smooths aggregate demand.
- Freshness: docs say `/usage` refreshes quota from the backend service; `agy usage` prints the same quota from the shell on v1.5.22+ (https://antigravity.google/docs/cli/commands/usage). `[local]` each `agy usage --json` call took about 1.7 s, started a backend session, and logged a `loadCodeAssist` call, so it is a live fetch, not a cache read. There is no `fetched_at` or cache timestamp in the JSON.
- `[local]` No quota call is available with Gemini API key auth; docs confirm `agy usage` is unavailable in that mode (https://antigravity.google/docs/cli/commands/usage).

### Account identity
- `[local]` `agy login --status` prints `Signed in as <email> (Google OAuth).` and exits 0 when signed in; docs state it exits 1 otherwise (https://antigravity.google/docs/install/). Parse the email only as an account key/label source; the token stays in the OS keyring.
- `[local]` `agy usage --json` contains no email, account id, or plan tier.
- Status line JSON while a TUI session is running includes `email`, `plan_tier`, and `quota` (bucket id to `remaining_fraction` or `remaining_amount`, `reset_time`, `reset_in_seconds`, `disabled`) (https://antigravity.google/docs/cli/statusline). This needs a custom `statusLine` command in settings, so it is not a drop-in source for Herdr and was not changed or tested here.
- Credentials live in the OS keyring, shared across Antigravity App, IDE and CLI (https://antigravity.google/docs/install/). Only one saved login exists per machine; there is no official multi-account isolation yet, and a feature request describes the keyring entry (e.g. `gemini:antigravity`) being overwritten by concurrent accounts (https://github.com/google-antigravity/antigravity-cli/issues/2276).

### Gaps
- No account/plan metadata inside usage JSON; pair it with `agy login --status`.
- No timestamp, schema version, or stability guarantee in the JSON.
- One active account per machine, so per-account history needs Herdr to snapshot results keyed by the signed-in email.
- No dollar/credit balance in this payload; pay-as-you-go credits are separate.

## 2. OpenCode Go

### `opencode stats` is not quota
- `[local]` `opencode stats --json` returns local usage stats only: keys `range` (from/to epoch ms), `sessions`, `subagents`, `prompts`, `steps`, `tokens` (input/output/reasoning/cache), `cost`, `tools`, `activeDays`, `streak`, `activity`, `models`. Help flags include `--days`, `--year`, `--all`, `--project`, `--models`, `--tools`, `--cost`, `--full`, `--limit`, `--json`.
- `[local]` It listed `opencode-go` models with `cost: 0`, which is expected for subscription usage. It has no limit windows, no reset time, and no remaining percentage. Treat it as local token/session history, not subscription quota.
- Community docs warn local cost estimates against fixed $12/$30/$60 caps disagree with the real console when monthly is spent or the subscription lapsed (https://github.com/djbclark/aiuse/blob/main/docs/opencode-go-quota.md). Do not derive remaining Go quota from `opencode stats`.

### Quota data over HTTP
- Official endpoint from docs: `GET https://opencode.ai/inference/go/v1/usage` with `Authorization: Bearer <token>` (https://opencode.ai/docs/go). Older/community implementations use `https://opencode.ai/zen/go/v1/usage` (https://github.com/DanielNinov/opencode-go-limits); docs now name `/inference/go/v1/usage`.
- Response shape (https://opencode.ai/docs/go):
  `{"usage":{"rolling":{"status":"ok","percent":30,"resetsAt":"ISO"},"weekly":{...},"monthly":{...}}}`.
  `status` is `ok` or `rate-limited`; `percent` is percent used, 0 to 100 (remaining = 100 - percent); `resetsAt` is ISO 8601. Before the 5-hour window starts, `rolling.resetsAt` is five hours from now.
- Errors: 401 invalid key; 403 key not covered by Go, with an explanatory error body (https://opencode.ai/docs/go). `[local]` no authenticated HTTP call was made, so live response and error behavior were not verified from this machine.
- Limits and windows: 5-hour limit is 20% of monthly allowance and starts on first use; weekly is 50% and resets Monday 00:00 UTC; monthly resets each billing cycle (https://opencode.ai/docs/go). `aiuse` notes monthly is the governing cap even when shorter windows reset (https://github.com/djbclark/aiuse/blob/main/docs/opencode-go-quota.md).
- Token to use: docs say the same key used for Go: subscriber's personal API key or a service account key on Go/Go Plus, any member's personal API key on Go Teams (https://opencode.ai/docs/go). Console API keys use `oc_sk_...`; key creation is a user action in the console and the full key is shown once (https://opencode.ai/docs/console/api).
- Freshness: live endpoint per request; no `fetchedAt` field. Polling at 30 to 60 s fits the response windows; the reference TUI plugin refreshes every 30 s (https://github.com/DanielNinov/opencode-go-limits).

### Account identity
- `[local]` OpenCode v2 stores saved credentials in SQLite at `~/.local/share/opencode/opencode.db`, table `credential` (docs confirm storage in server SQLite, not `auth.json`: https://opencode.ai/v2/docs/cli/providers).
- `[local]` Table columns: `id`, `integration_id`, `label`, `value`, `connector_id`, `method_id`, `active`, `time_created`, `time_updated`. Local OpenCode row: `integration_id='opencode'`, `label='Personal'`, `active=1`. `value` is JSON with schema `type`, `methodID`, `refresh`, `access`, `expires`, `metadata`; credential schema confirms OAuth and Key variants (https://raw.githubusercontent.com/anomalyco/opencode/v2/packages/schema/src/credential.ts).
- `[local]` Non-secret metadata keys present: `metadata.server`, `metadata.accountID`, `metadata.email`, `metadata.orgID`, `metadata.orgName`. Use `metadata.email` or `accountID` and `orgName` for the account label; never read or log `access`, `refresh`, or `value` beyond JSON key inspection.
- `[local]` `opencode auth list --format json` returns only integration id/name, connection id, label (`Personal`), and method (`oauth`), not email. Active account is the row with `active=1`; schema supports multiple credentials. Docs describe adding/switching accounts with `auth login`, `auth switch`, `/connect` (https://opencode.ai/v2/docs/cli/providers).
- `[local]` The only stored OpenCode credential here is OAuth `type: "oauth"`, not an `oc_sk_` key. Whether the OAuth `access` token is accepted by `/go/v1/usage` is unverified. The community plugin expects an `opencode-go` API key in legacy `auth.json` (https://github.com/DanielNinov/opencode-go-limits); v2 stores credentials in SQLite, so that path does not directly apply.

## 3. Grok Build CLI (`grok`)

### Local state and gaps
- `[local]` Installed `grok` 0.2.3 is Grok Build TUI. `grok --help` has no usage/quota/billing subcommand; installed docs slash-command list has no `/usage` either (`~/.grok/docs/user-guide/04-slash-commands.md`). `grok models` prints `You are not authenticated.`
- `[local]` `~/.grok/auth.json` has one entry keyed by an OIDC issuer/client id. Its fields are `key`, `refresh_token`, `auth_mode`, `expires_at`, `email`, `first_name`, `last_name`, `user_id`, `principal_id`, `principal_type`, `team_id`, `oidc_issuer`, `oidc_client_id`, `profile_image_asset_id`, `coding_data_retention_opt_out`, `create_time`. The stored `expires_at` is in the past (about 200 days), which explains the not-authenticated status. No login, refresh, or billing call was performed because refresh would write auth files.
- Local auth guide says credentials live in `~/.grok/auth.json`, tokens expire after about 7 days, and the CLI refreshes them silently (`~/.grok/docs/user-guide/02-authentication.md`).

### Quota data
- xAI's own docs tell users to check usage in the web dashboard (`https://grok.com/dashboard/usage` for The X Subscription, `https://grok.com/dashboard/billing` for legacy plans); they document no CLI command (https://docs.x.ai/help/models-and-usage/usage-limits).
- Official CLI source exposes billing to clients via the ACP JSON-RPC extension `x.ai/billing` (called as `_x.ai/billing` over `grok agent stdio`). It calls `GET {cli_chat_proxy_base_url}/billing?format=credits` with `Authorization: Bearer <auth.key>`, token-auth and user-id headers, then returns `BillingConfigResponse` (https://raw.githubusercontent.com/xai-org/grok-build/main/crates/codegen/xai-grok-shell/src/extensions/billing.rs).
- Response fields from that struct: `config.creditUsagePercent` (0 to 100, percent used; prefer it), `config.currentPeriod` (`type` weekly or monthly enum, `start`, `end`), `config.prepaidBalance` (`{val}` USD cents), `config.onDemandCap`, `config.onDemandUsed`, `config.isUnifiedBillingUser`, deprecated `monthlyLimit`/`used`/`billingPeriodStart`/`billingPeriodEnd`, `config.history`; top-level `onDemandEnabled` and `subscriptionTier`. There is also `x.ai/auto-topup-rule` returning `rule` fields (same source).
- Community tools call the same proxy directly: `GET https://cli-chat-proxy.grok.com/v1/billing?format=credits` and `/v1/user?include=subscription` or `/v1/settings` for plan display (https://github.com/toml01/grok-usage, https://github.com/ColumbusLabs/QuotaKit/blob/main/docs/grok.md). QuotaKit prefers `grok agent stdio` with JSON-RPC `initialize` then `_x.ai/billing`, with short timeouts, and falls back to REST with `x-xai-token-auth: xai-grok-cli`.
- Windows: xAI docs say The X Subscription paid plans have one weekly pool for first-party models shared across Grok Build, Bot and apps, resetting weekly; prepaid credit does not reset and lasts 365 days. Legacy plans have two monthly pools (first-party and Other Models), resetting with the billing cycle (https://docs.x.ai/help/models-and-usage/usage-limits).
- Freshness: source comments say every prompt, `/usage` and poll path hits `x.ai/billing`; response has no fetched timestamp. Prepaid balance is separate from the included quota pool (https://github.com/ColumbusLabs/QuotaKit/blob/main/docs/grok.md).

### Account identity
- `[local]` Non-secret identity fields in `~/.grok/auth.json`: `email`, `user_id`, `principal_id`, `principal_type`, `team_id`, `auth_mode`, `expires_at`, plus issuer/client id key. Read only these fields; never read `key` or `refresh_token`.
- Community QuotaKit docs use the same auth-file fields for identity (`email`, `team_id`, `first_name`/`last_name`, `auth_mode`, `principal_type`) and report that team principals currently get identity-only with team usage unavailable (https://github.com/ColumbusLabs/QuotaKit/blob/main/docs/grok.md). Login/account switch is handled by `grok login`; local docs say credentials persist in `auth.json` and `grok login` switches accounts.

## Recommendation

1. Use a per-account snapshot model: `{source, accountKey, accountLabel, fetchedAt, windows[], rawStatus}`. Key by a stable hash of the source identifier (agy email, OpenCode `accountID`/email, Grok `user_id` or email) and store display alias separately; do not put raw emails in logs or notes.
2. agy: run `agy usage --json` on demand or every 60 s, parse `command.data.groups[].buckets[]`, show `remaining_fraction * 100` plus `reset_time`. Pair with `agy login --status` for the account label. Treat absence of data when signed in with a Gemini API key as "no quota source". Because one machine login backs App/CLI/IDE, snapshot history keyed by email is the only way to keep per-account history.
3. OpenCode Go: show `rolling`, `weekly`, `monthly` as `100 - percent`, with `resetsAt` and `status`. Read account identity and label from the read-only SQLite `credential` metadata (active row, plus inactive rows if keys are available). Before building, decide with the user how Herdr gets a usable Go key: either verify the stored OAuth access token against the usage endpoint with consent, or have the user provision a personal API key for the panel. Do not compute quota from `opencode stats`.
4. Grok: there is no CLI usage command in 0.2.3. If needed, implement the official-source path `grok agent stdio` with JSON-RPC `initialize` and `_x.ai/billing` and a short timeout, falling back to REST only if acceptable. Read identity from non-secret `auth.json` fields. If auth is expired, show "sign in required" and tell the user to run `grok login`; do not refresh credentials from the panel. Mark team principals as unsupported until verified.

## Open risks / unverified

- Grok quota was read from public source and community docs only; local auth is expired and no live billing response was tested. The billing shape may change between CLI versions.
- OpenCode Go usage endpoint was not called locally. Docs name `/inference/go/v1/usage` and API keys; older plugins use `/zen/go/v1/usage`. Acceptance of the locally stored OAuth token is unknown.
- `agy usage --json` has no schema version or fetch timestamp; the tab-separated `response` string is fragile, so parse `command.data` only.
- Secret handling: all three stores contain tokens alongside identity fields (`credential.value` in OpenCode SQLite, `key`/`refresh_token` in Grok auth, OS keyring for agy). Only expose non-secret metadata to UI/Herdr; keep any token handling server-side and never log it.
- Multi-account support differs: OpenCode supports multiple saved credentials and switching; agy uses one shared OS keyring login; Grok auth file appears single-account per issuer/login.
