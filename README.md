# Limits

Shows coding-pass usage limits as a small ring in the coding rail, immediately before **Inbox**.

- Sources:
  - **OpenCode Go**: 5-hour, weekly and monthly limits from `GET https://opencode.ai/zen/go/v1/usage`.
  - **Vercel Token Pass**: 5-hour window and monthly Token Pass allowance from `GET https://ai-gateway.vercel.sh/v1/credits` (no weekly window; Token Pass-scoped keys that can't read `/v1/credits` show an explanation).
- The ring and its hover tooltip follow the model provider used by the open chat's main conversation. With no chat open they follow the nearest session default provider at the current workspace, else the first offered provider there.
- Opening the popover lists **every provider listed at the workspace**, active provider first: each gets its own section with its limits details or its handled problem/untracked message, so OpenCode Go (say, no subscription) and an active Vercel Token Pass appear together.
- The ring is always visible once it settles: while loading it shows an empty track; for an untracked provider it shows a muted `–`; for a missing/expired/invalid key, no subscription, or a failed fetch it shows a muted `!`. Hovering or opening the popover explains the problem (for example "OpenCode Go: API key expired — re-sign in or create a new key in OpenCode Console" or "Vercel Token Pass: No API key — sign in to the model provider").
- With a snapshot, the ring fills with the source's 5-hour used share (else its first window, e.g. Vercel Plus monthly) in the chat context meter's colours: brand blue below 80%, warning from 80%, negative from 95%.
- In the popover, each window has its own dot colour from Pi Roam's palette: 5-hour brand blue, weekly data-viz 400 (teal), monthly data-viz 700 (purple).
- On reload, an empty track ring holds the slot while the provider and first answer load, so the icon does not pop in late.
- Hovering the ring shows a tooltip with the source, used share and reset countdown; pressing it opens a popover in the same shape as the chat's context figure popover, listing each window's used share and next reset time (a window that starts on first request says so).
- The server resolves each provider's API key through the documented `ModelProvider.authorize` server interface (`pi.providers`), using only the request-scoped API key for the fixed usage endpoint. It never reads private provider stores or secrets tables; keys never reach the page and never appear in reasons or logs. The key you save with **Add provider** is the single credential for chat and limits.
- It does not modify `pi.coding`: it is a page hold that inserts a slot before the rail foot's `[data-coding-inbox-entry]` and portals the ring into it.

## Install

```sh
pi-roam plugin install https://github.com/umarahzamy/pi-roam-limits
```

Add/sign in the provider normally in Pi (**Settings → + New → Model provider**). No environment variables are needed by this plugin. To replace a key, re-sign in on the model provider's settings; an unavailable answer is cached for up to 5 minutes, and a successful answer for 15 seconds.

## Develop

Use Node.js 26.15.1 or newer:

```sh
npm install --ignore-scripts
npm test
npm run check
```

See [AGENTS.md](AGENTS.md) for repository rules and [docs/limits-contract.md](docs/limits-contract.md) for the route, DOM, styling and source contract.
