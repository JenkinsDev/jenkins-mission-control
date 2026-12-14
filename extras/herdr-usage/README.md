# Herdr usage collector

Runs on one machine, reads what is left on each subscription logged in there, writes `~/.local/state/herdr/usage.json` atomically and prints the same JSON.

It reads only these sources:

- Claude Code: the Claude Agent SDK usage method (`usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET`) and the account info from the same SDK initialization. It opens a session without sending a prompt, reads usage, and closes the session. Requires the `claude` CLI on `PATH`.
- Codex: `codex app-server` JSON-RPC `account/read` and `account/rateLimits/read`. Requires `codex` on `PATH`.
- Antigravity: `agy login --status` and `agy usage --json`. Requires `agy` on `PATH`.
- OpenCode Go: `GET https://opencode.ai/inference/go/v1/usage` with an OpenCode Go API key you create and provide yourself.

The collector never reads tool credential files, keychain entries or stored tokens, and never calls a private or undocumented endpoint. Each tool has its own 20 second timeout, so one failing tool does not stop the others. A tool that is not installed reports `not-installed`. Emails appear only in the output file and stdout.

On a failed read the collector keeps the last good `limits` for the same tool and account from the previous `usage.json`, with its old `at`, and sets `state` to `error`.

## Run

Requires Node 20 or newer.

```sh
cd extras/herdr-usage
npm install
node collect.mjs
```

Run it on demand or on a timer of about five minutes. The JSON shape is documented in `features/herdr-redesign/notes/usage-contract.md`.

## Add the OpenCode Go key

Create a Go API key in the OpenCode console, then store it in one of these places:

- Environment variable `OPENCODE_GO_KEY`
- File `~/.config/herdr-usage/opencode-go.key`, containing only the key

For example:

```sh
mkdir -p ~/.config/herdr-usage
chmod 700 ~/.config/herdr-usage
printf '%s\n' 'oc_sk_your_key_here' > ~/.config/herdr-usage/opencode-go.key
chmod 600 ~/.config/herdr-usage/opencode-go.key
```

No key or an invalid key gives `no-access`. The account label is optional: set `OPENCODE_GO_LABEL` or write a label to `~/.config/herdr-usage/opencode-go.label`. Without a label, `account` is `null`.
