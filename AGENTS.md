# Repository rules

## Identity

- Plugin id: `umarahzamy.limits`
- Title: `Limits`
- Requires: `pi.coding`
- Source: `git:github.com/umarahzamy/pi-roam-limits`
- Server environment: `OPENCODE_API_KEY` (never logged, never sent to the page)

## Files

- `contract.ts` — `LimitsWindowKind`, `LimitsWindow`, `LimitsSnapshot`, `LimitsAnswer` (the usage route's answer).
- `limits-format.ts` — pure helpers: `clampPercent`, `semanticOf` (context meter thresholds), `countdown`.
- `limits-source.ts` — the OpenCode Go adapter: `parseOpenCodeGoUsage`, `fetchOpenCodeGoUsage`.
- `server.ts` — the usage route (`GET /x/umarahzamy.limits/usage`) with a 15 s snapshot cache, 5 min unavailable cache and in-flight sharing.
- `web.tsx` — the page hold: adopted stylesheet, rail-foot slot observer, ring button, hover tooltip, popover details.
- `messages.ts` — English labels and countdown/percentage formatting.
- `plugin.ts` — plugin name factory; no imports from the plugin.
- `test/limits.test.ts` — pure tests for formatting, thresholds, parsing and fetching.
- `docs/limits-contract.md` — route, source mapper, DOM anchors, CSP and popup contract.

## Stable contracts

- Route: `GET /x/umarahzamy.limits/usage` (private; the page fetches it with `Authorization: Bearer <PAGE_SIGN_IN_STORAGE token>`; `?fresh` skips the server cache). A good answer is cached 15 s, `unavailable` 5 min, errors not cached. Answer JSON is `LimitsAnswer`:
  - `{ kind: "ok", snapshot: { source, sourceLabel, windows, checkedAt } }`
  - `{ kind: "unavailable", reason }` — missing key (`missing-key`) or OpenCode Go refusing the key (`http-401`, `http-403`)
  - `{ kind: "error", reason }` — `timeout`, `network`, `http-<status>`, `malformed`
- OpenCode Go mapper (`limits-source.ts`):
  - Endpoint `GET https://opencode.ai/zen/go/v1/usage`, header `authorization: Bearer <OPENCODE_API_KEY>`.
  - `usage.rolling` → `{ kind: "session", label: "5-hour" }`, `usage.weekly` → `{ kind: "weekly", label: "Weekly" }`, `usage.monthly` → `{ kind: "monthly", label: "Monthly" }`, each `{ usedPercent, resetsAt }`; percent clamped 0–100; missing or malformed fields reject the whole answer (`malformed`).
- Thresholds and colours (`semanticOf`, `STYLE` in `web.tsx`):
  - The ring and the 5-hour bar mirror the chat context meter: neutral below 80% (`--semantic-color-background-fill-primary`), warning from 80% (`--semantic-color-border-warning`), negative from 95% (`--semantic-color-border-negative`).
  - The popover's window dots use one fixed colour per window (`[data-limits-dot][data-window]`), like the context cost figure: `session` → `--semantic-color-background-fill-primary`, `weekly` → `--semantic-color-background-fill-data-viz-400` (teal), `monthly` → `--semantic-color-background-fill-data-viz-700` (purple).
  - Forced colours use `Highlight`/`CanvasText` with `forced-color-adjust: none`.
- DOM contracts (Pi Roam 1.12):
  - Coding rail foot: `[data-coding-rail-foot]`; built-in Inbox entry: `[data-coding-inbox-entry]`; collapse control `[data-coding-rail-collapse]`.
  - Inserted slot: `<span data-umarahzamy-limits-host>` before the foot's Inbox entry (fallback: before the collapse control, else appended); removed on unmount.
  - Slot style: adopted stylesheet `[data-umarahzamy-limits-host] { display: contents; }`.
  - Built-in hooks rendered by the plugin: trigger `[data-umarahzamy-limits]`, ring `[data-umarahzamy-limits-ring]`, popup `[data-umarahzamy-limits-popup]`, rows `[data-limits-row="<kind>"]` / `[data-limits-reset="<kind>"]`.
  - The page hold removes the MutationObserver and the inserted slot on unmount; the ring fetches only while attached to a rail foot that exists.
- Behaviour:
  - Ring fill = 5-hour used percent (the snapshot window with `kind: "session"`, else the first window).
  - The button's `aria-label` and an Elanor `Tooltip` carry the used share and reset countdown ("resets in …", "resets now"); pressing opens a `Popover` (`usePopup`) with the source label, 5-hour share and bar, and a row plus "Resets" line (countdown plus local time) for each window.
  - Reset time shows countdown (at most two units) plus local clock (5-hour) or weekday/day/month and clock (weekly, monthly), formatted inside the message catalog so the Pi language's formats apply.
  - Refresh on mount, on `visibilitychange` to visible, every 60 s while visible, and when the popover opens; a failed `error` refresh keeps the last good snapshot; `unavailable` (no key, 401/403) clears it and closes the popover. Until the first request settles, an `aria-hidden` placeholder (`[data-umarahzamy-limits-placeholder]`, same 24 px / narrow 40 px box) shows the empty track ring (`LimitsRing` at 0%); once settled with no snapshot, nothing shows.
  - A 15 s ticker recomputes the countdown text; the rail button's fill and touch sizes mirror `rail.module.css` through rules scoped to `[data-umarahzamy-limits-host] > [data-icon-button]`.
- Adding a source: add an adapter in `limits-source.ts` (or a new module) answering the same `LimitsAnswer` and label its windows; the page is source-agnostic.

## Constraints

- Do not modify `pi.coding` or other built-ins; work through the DOM anchors and public web APIs above.
- No inline styles or `<style>` elements (Pi's CSP); use the adopted stylesheet and SVG presentation attributes only. Forced-colour rules must match the normal rules' selector specificity and set `forced-color-adjust: none` with `Highlight`.
- Never send `OPENCODE_API_KEY` (or the page's sign-in token) to the wrong side, log them, or put them in an error/reason: the page sends only its own Bearer token to Pi's route; the server sends only `OPENCODE_API_KEY` to OpenCode.
- Keep the route path, answer shape, source mapper and DOM hooks stable; update README/docs and bump versions for behavior changes.
- Keep the MutationObserver disconnect, slot removal and fetch abort cleanup; no leaked DOM nodes or timers on unmount.

## Checks

Use Node >= 26.15.1 (the shell default may be older):

```sh
PATH="$HOME/.local/share/pi/install/current/node/bin:$PATH" npm test
PATH="$HOME/.local/share/pi/install/current/node/bin:$PATH" npm run check
```

`npm test` runs `test/limits.test.ts`; `npm run check` runs TypeScript, Biome with warnings as errors, and `pi-roam plugin check .`. For UI changes, smoke test in a running Pi Roam: the ring appears before Inbox in expanded, collapsed and drawer rails; hover shows the reset tip; clicking opens the popover with 5-hour, weekly and monthly rows; the ring hides without `OPENCODE_API_KEY`.

## Changes and releases

- Commit subjects: one-line Conventional Commit, no scope.
- Behavior changes: bump `package.json` and `plugin.json` together (minor for new capability, patch for fixes), add `## [<version>]` to `CHANGELOG.md`, and update README/docs.
- Docs-only or repository-hygiene changes do not bump versions.
- After pushing:

```sh
pi-roam plugin update git:github.com/umarahzamy/pi-roam-limits
```

Verify `~/.local/share/pi/pis/default/server/last-apply.json` has no `failed` entries, `stopped: null`, `restartNeeded: []`.

## Stop and ask

- Stop before changing the route path, answer shape or the source mapper's endpoint/field mapping.
- Stop if Pi Roam changes the rail foot DOM (`[data-coding-rail-foot]`, `[data-coding-inbox-entry]`, `[data-coding-rail-collapse]`) or the popover/context-meter tokens, or if OpenCode changes the usage endpoint's shape.
- Do not add other metrics (tokens, cost, totals) without a person asking; this plugin is limits only.
- Do not force-push or rewrite history.
