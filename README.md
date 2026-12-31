# Limits

Shows coding-pass usage limits as a small ring in the coding rail, immediately before **Inbox**.

- Sources:
  - **OpenCode Go** (`OPENCODE_API_KEY`): 5-hour, weekly and monthly limits from `GET https://opencode.ai/zen/go/v1/usage`.
  - **Vercel Token Pass** (`AI_GATEWAY_API_KEY`): 5-hour window and monthly Token Pass allowance from `GET https://ai-gateway.vercel.sh/v1/credits` (no weekly window; Token Pass-scoped keys that can't read `/v1/credits` show an explanation).
- The ring and its hover tooltip follow the model provider used by the open chat's main conversation. With no chat open they follow the nearest session default provider at the current workspace, else the first offered provider there.
- Opening the popover lists **every provider listed at the workspace**, active provider first: each gets its own section with its limits details or its handled problem/untracked message, so OpenCode Go (say, no subscription) and an active Vercel Token Pass appear together.
- The ring is always visible once it settles: while loading it shows an empty track; for an untracked provider it shows a muted `–`; for a missing/expired/invalid key, no subscription, or a failed fetch it shows a muted `!`. Hovering or opening the popover explains the problem (for example "OpenCode Go: API key expired — create a new key in OpenCode Console" or "Vercel Token Pass: No API key — set AI_GATEWAY_API_KEY").
- With a snapshot, the ring fills with the source's 5-hour used share (else its first window, e.g. Vercel Plus monthly) in the chat context meter's colours: brand blue below 80%, warning from 80%, negative from 95%.
- In the popover, each window has its own dot colour from Pi Roam's palette: 5-hour brand blue, weekly data-viz 400 (teal), monthly data-viz 700 (purple).
- On reload, an empty track ring holds the slot while the provider and first answer load, so the icon does not pop in late.
- Hovering the ring shows a tooltip with the source, used share and reset countdown; pressing it opens a popover in the same shape as the chat's context figure popover, listing each window's used share and next reset time (a window that starts on first request says so).
- The server reads the keys from Pi's login shell environment first (followed live through `pi.shell-env`, so a key sourced from shell startup files like `~/.exports.sh` via `~/.bashrc` takes effect without a restart), falling back to the server process environment; keys never reach the page and never appear in reasons or logs.
- It does not modify `pi.coding`: it is a page hold that inserts a slot before the rail foot's `[data-coding-inbox-entry]` and portals the ring into it.

## Install

```sh
pi-roam plugin install https://github.com/umarahzamy/pi-roam-limits
```

Set `OPENCODE_API_KEY` and/or `AI_GATEWAY_API_KEY` in your shell startup files (for example `source ~/.exports.sh` from `~/.bashrc` or a file it sources) or in the environment Pi Roam's server starts with. The plugin follows those variables through Pi's shell environment plugin and falls back to the server environment; changing a followed variable clears that source's cache, so the next refresh (or opening the popover) uses the new key without a restart. Without a key change, an unavailable answer is cached for up to 5 minutes.

## Develop

Use Node.js 26.15.1 or newer:

```sh
npm install --ignore-scripts
npm test
npm run check
```

See [AGENTS.md](AGENTS.md) for repository rules and [docs/limits-contract.md](docs/limits-contract.md) for the route, DOM, styling and source contract.
