# Limits

Shows the **OpenCode Go** 5-hour usage limit as a small ring in the coding rail, immediately before **Inbox**.

- The ring fills with the 5-hour used share (0–100%) in the chat context meter's colours: brand blue below 80%, warning from 80%, negative from 95%.
- In the popover, each window has its own dot colour from Pi Roam's palette: 5-hour brand blue, weekly data-viz 400 (teal), monthly data-viz 700 (purple).
- On reload, an empty track ring holds the slot while the first answer loads, so the icon does not pop in late.
- Hovering the ring shows a tooltip with its used share and reset countdown; pressing it opens a popover in the same shape as the chat's context figure popover, listing the 5-hour, weekly and monthly limits with their next reset times.
- The server reads `OPENCODE_API_KEY` from its environment and calls `GET https://opencode.ai/zen/go/v1/usage`; the key never reaches the page.
- It shows nothing while there is no key, no OpenCode Go subscription, or the first fetch failed. It is for OpenCode Go for now; the page draws whatever windows a source answers, so another endpoint is another server adapter.

It does not modify `pi.coding`: it is a page hold that inserts a slot before the rail foot's `[data-coding-inbox-entry]` and portals the ring into it.

## Install

```sh
pi-roam plugin install https://github.com/umarahzamy/pi-roam-limits
```

Set `OPENCODE_API_KEY` in the environment Pi Roam's server starts with (it is read on each refresh, so a restart picks up a new key).

## Develop

Use Node.js 26.15.1 or newer:

```sh
npm install --ignore-scripts
npm test
npm run check
```

See [AGENTS.md](AGENTS.md) for repository rules and [docs/limits-contract.md](docs/limits-contract.md) for the route, DOM, styling and source contract.
