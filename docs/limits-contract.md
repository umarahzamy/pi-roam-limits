# Limits reference

## Overview

The plugin adds a small ring before the coding rail's Inbox entry showing coding-pass limits for the active model provider: OpenCode Go (5-hour, weekly, monthly) and Vercel Token Pass (5-hour, monthly). The ring and its hover tooltip follow the provider used by the open chat's main conversation; with no chat session they follow the nearest session default provider at the current workspace, else the first provider offered there. Pressing opens a popover that lists every provider listed at the workspace (active first), each with its windows and reset times or its handled problem/untracked/loading message. It is read-only: one server route maps the provider thing's kind to a source, reads the source's endpoint with the key followed from Pi's login shell environment (falling back to the server process environment), and the page holds the ring in the rail foot.

## Server route

`GET /x/umarahzamy.limits/usage?provider=<provider thing id>` (not public; Pi Roam routes have no cookies, so the page fetches it with `Authorization: Bearer <token>`, the tab's `sessionStorage[PAGE_SIGN_IN_STORAGE]` token, else `localStorage[SIGN_IN_STORAGE]`). `?fresh` skips the in-memory cache; a good answer is cached 15 s per source, an `unavailable` answer 5 min per source, errors are not cached, and concurrent requests for one source share one fetch.

The server reads the provider thing's kind with `Things.kindOf`, takes the suffix of `pi.providers.<type>` (e.g. `pi.providers.opencode-go` → `opencode-go`, `pi.providers.vercel-ai-gateway` → `vercel-ai-gateway`) and maps it to a source in `sources.ts` (OpenCode Go covers `opencode-go`; Vercel Token Pass covers `vercel-ai-gateway`). Unknown providers answer `{ kind: "untracked", provider }`.

```jsonc
// ok
{
  "kind": "ok",
  "snapshot": {
    "source": "opencode-go",
    "sourceLabel": "OpenCode Go",
    "checkedAt": 1798464604697,
    "windows": [
      { "kind": "session", "label": "5-hour", "usedPercent": 9, "resetsAt": "2026-12-28T13:45:56.000Z" },
      { "kind": "weekly", "label": "Weekly", "usedPercent": 3, "resetsAt": "2027-01-04T00:00:00.000Z" },
      { "kind": "monthly", "label": "Monthly", "usedPercent": 86, "resetsAt": "2026-12-30T11:31:38.000Z" }
    ]
  }
}
// unavailable (no key, expired key, invalid key, no subscription, or a key not allowed to read usage)
{
  "kind": "unavailable",
  "source": "opencode-go",
  "sourceLabel": "OpenCode Go",
  "reason": "expired-key"
}
// error (timeout, network, other HTTP status, malformed body, or Vercel's temporary null balance)
{ "kind": "error", "source": "vercel-token-pass", "sourceLabel": "Vercel Token Pass", "reason": "balance-unavailable" }
// provider has no limits source
{ "kind": "untracked", "provider": "<provider thing id>" }
```

- Keys are resolved on each server fetch through the documented `ModelProvider.authorize` server interface: the server holds the provider thing via `thingAs(self, ModelProvider)` under `ServerRuntime` root and uses only `auth.apiKey` in memory for the fixed vendor usage endpoint. It never reads private provider/secrets tables or `EncryptedValueStore`; the key never appears in the answer, an error reason or a log. Provider auth failures map to value-free reasons (`missing-key`, `key-failed`, `sign-in-again`, `configured-provider`, `provider-auth`, `timeout`). A missing key makes no request.
- Timeout is 10 s (`AbortSignal.timeout`); `signal.aborted` after a fetch rejection is reported as `timeout`, otherwise `network`.
- An `error` answer isn't cached; the page keeps showing its last good snapshot. An `unavailable` answer replaces it; an open popover stays open and explains the new answer.

### Reason codes and messages

- `missing-key` → "No API key — sign in to the model provider"
- `expired-key` → "API key expired — re-sign in or create a new key in OpenCode Console" / "…in Vercel AI Gateway"
- `invalid-key` → "API key invalid — check the key in the model provider's settings" (covers non-existent keys, wrong keys and `Unauthorized`/`Invalid credential`)
- `sign-in-again` → "Sign in again in the model provider's settings"
- `key-failed` → "Couldn't read the provider's API key"
- `configured-provider` → "Limits can't read a customized provider's key yet"
- `provider-auth` → "Couldn't get the provider's API key"
- `no-subscription` → "No active OpenCode Go subscription" / "No active Vercel Token Pass"
- `forbidden` → "This key can't read usage" (OpenCode) / "This key can't read Token Pass usage — use a standard AI Gateway key" (Vercel)
- `balance-unavailable` → "Couldn't read Token Pass balance right now" (retried, not cached)
- `no-token-pass` → "No Token Pass data — check the key's team has an active Token Pass" (HTTP 402 without a parsable Token Pass)
- `timeout`, `network`, `http-<status>`, `malformed`, `page-http-<status>`, `unauthorized` (Pi route rejected the page token) → corresponding wording.

## OpenCode Go adapter

`limits-source.ts` calls `GET https://opencode.ai/zen/go/v1/usage` with `authorization: Bearer <resolved provider API key>` and `accept: application/json`.

The response shape verified against the live endpoint:

```json
{
  "usage": {
    "rolling": { "status": "ok", "percent": 9, "resetsAt": "2026-12-28T13:45:56.000Z" },
    "weekly": { "percent": 3, "resetsAt": "2027-01-04T00:00:00.000Z" },
    "monthly": { "percent": 86, "resetsAt": "2026-12-30T11:31:38.000Z" }
  }
}
```

- `rolling` → `session` / `5-hour`; `weekly` → `weekly` / `Weekly`; `monthly` → `monthly` / `Monthly`.
- `percent` is the used share and is clamped to 0–100; `resetsAt` must parse as a date; any missing window or malformed field rejects the whole body as `malformed`.

OpenCode's non-OK responses observed on 2026-12-31:

- Invalid/non-existent key on `/usage`: `401 {"type":"error","error":{"type":"AuthError","message":"Unauthorized"}}`; on `/models`: `401 {"error":{"type":"authentication_error","message":"Invalid credential"}}` → `invalid-key`.
- Expired key: `401 {"error":{"type":"authentication_error","code":"api_key_expired","message":"This API key has expired. Create a new API key in OpenCode Console and replace it in your client or secret store. Signing in again will not renew this key…"}}` → `expired-key`.
- Docs (`https://opencode.ai/docs/console/go`): "Requests without a valid key return HTTP 401. Keys Go doesn't cover return HTTP 403 with a message that explains why, for example when the workspace has no active Go subscription." A 403 mentioning subscription/plan/entitlement → `no-subscription`; any other 403 → `forbidden`.
- Other non-OK statuses → `error` with `http-<status>`. Provider error text is only inspected for classification; it is never surfaced or logged.

## Vercel Token Pass adapter

`limits-vercel.ts` calls `GET https://ai-gateway.vercel.sh/v1/credits` with `authorization: Bearer <resolved provider API key>` and `accept: application/json`.

The fixture shape (`token_pass`):

```json
{
  "balance": "12.50",
  "total_used": "7.50",
  "token_pass": {
    "granted": "20",
    "remaining": "7.5",
    "resets_at": "2027-01-15T00:00:00.000Z",
    "window": {
      "limit": "5",
      "used": "1.25",
      "started_at": "2026-12-31T10:00:00.000Z",
      "resets_at": "2026-12-31T15:00:00.000Z"
    }
  }
}
```

- `token_pass: null` or absent → `unavailable` `no-subscription`; `granted === 0` → `no-subscription`.
- `remaining: null` → `error` `balance-unavailable` (retried); invalid/negative/non-decimal remaining → `malformed`.
- `token_pass.window` (when not `null`) → `session` / `5-hour`, `usedPercent = clamp(used / limit × 100)`, `resetsAt` from `window.resets_at` (null/empty → `null`, shown as "Starts on first request"; invalid date string → `malformed`); missing/invalid/zero `limit` or `used` → `malformed`.
- Monthly window label `Monthly`, `resetsAt` from `token_pass.resets_at` (null/empty → `null`; invalid date → `malformed`), `usedPercent = clamp((granted − remaining) / granted × 100)`; `granted` may be a number or decimal string and defaults to `window.limit × 5` when omitted (the API documents the window limit as 20% of the monthly grant; both missing → `malformed`). Extra remaining over granted clamps to 0%.
- Token Pass has no weekly window: Plus plans (`window: null`) show the monthly window only.
- `balance` and `total_used` are ignored: no total metrics are shown.
- HTTP 402 is accepted and parsed like 200 because a team with zero AI Gateway credit can still have an active Token Pass; a 402 whose payload isn't a usable Token Pass (malformed, `token_pass: null` or `remaining: null`) → `unavailable` `no-token-pass`. 401 expired/invalid like OpenCode; 403 mentioning "no active" subscription/Token Pass → `no-subscription`, other 403 (including a Token Pass-scoped key that can't read `/v1/credits`) → `forbidden`; other statuses → `error` `http-<status>`.

A second source is another adapter answering the same `LimitsAnswer` plus a `sources.ts` descriptor; the page draws `sourceLabel` and every window in order, and uses the `session` window (else the first) for the ring.

## Provider selection and rail slot

- The address's route comes from `useRoute()` (`/v1/web/kit`), reactive over history changes: `target`/`at` routes use `route.target.workspace`; `home`/`unknown` routes use Pi's real workspace id from `useWorkspace(PI_WORKSPACE, ["info"])` (`PI_WORKSPACE` is the `""` sentinel and is never passed to defaults/models hooks).
- A session workspace (`useSessionAgent(workspace, [])` ready): `useMainConversation` → `useHeld(ConversationChoice, { session, conversation }, ["model"])` gives the main conversation's chosen `provider`; if unset/unavailable it falls back to `useNearestDefaults(session)`'s default model provider, else the last provider with models in `useSessionModels(session, "own")`.
- A non-session workspace (project, Pi, person, group): `useNearestDefaults(workspace)`'s default model provider, else the last provider with models in `useSessionModels(workspace, "new")`.
- The popover's all-listed data: `useSessionModels` rows at the workspace (`own` inside a session, `new` otherwise) become `ListedProvider { provider, label }` entries; the active provider is kept in the list even if rows are unavailable. `AllLimitsSources` renders the active provider from the page's active answer and fetches every other listed provider (`?provider=<id>`) only while the popover is open, polling every 60 s while visible; untracked providers show "Limits are not tracked for this provider".
- The page is a `pageHold`: it mounts with the page, adopts one `CSSStyleSheet` into `document.adoptedStyleSheets`, and observes `document.body` child changes.
- Anchor: the coding rail's foot `[data-coding-rail-foot]`. If several exist (one hidden for the other width), the one `checkVisibility()` reports shown is used, else the first.
- Inserted slot: `<span data-umarahzamy-limits-host>` before the foot's `[data-coding-inbox-entry]`; if there is no Inbox entry, before `[data-coding-rail-collapse]`, else appended. The slot is re-inserted when React removes or moves it; the observer re-checks on each child change.
- Slot CSS: `[data-umarahzamy-limits-host] { display: contents; }`, so the portaled button sits in the foot's own flex row/column (expanded row, collapsed column, phone drawer) with the built-in gap.
- Unmount: observer disconnected, slot removed, stylesheet removed, fetch aborted.

## Ring, colours and popup

- Trigger: Elanor `IconButton` (`density="compact"`) rendered through `Popover.Trigger` and `Tooltip.Trigger`, with `data-umarahzamy-limits` and `data-limits-state` (`ok`, `unavailable`, `error`, `untracked`) and `aria-label` (with a snapshot: `<source> · <label> limit: <used>, resets in <countdown>` / `resets now` / `starts on first request`; otherwise `<source>: <problem>`). Hover and keyboard focus show Elanor's `Tooltip` (`[data-umarahzamy-limits-tip]`) with the same wording; there is no native `title`.
- Because the button is inside the injected span, the stylesheet repeats the rail's direct-child sizing: `[data-umarahzamy-limits-host] > [data-icon-button]::before` is `--semantic-dimension-size-small`, and below 48rem the button is `--semantic-dimension-size-medium`.
- `Popover` comes from `@earendil-works/pi-roam/v1/web` with `usePopup`: Back/Forward close it; it is a page overlay while open; position `side="top"` `align="start"` `sideOffset={4}`.
- Ring SVG: 16×16 viewBox, radius 5.5, stroke width 2, track `--semantic-color-background-fill-secondary`, fill arc rotated to start at the top (`transform="rotate(-90 8 8)"`), `stroke-dasharray = 2πr`, `stroke-dashoffset = 2πr × (1 − used/100)` set as attributes (no inline styles).
- The ring and the primary bar mirror the chat context meter's threshold colours (`plugins/transcript/figures.tsx`, `figures.module.css` and Elanor's `Meter`):
  - neutral (`share < 0.8`): `--semantic-color-background-fill-primary`
  - warning (`0.8 ≤ share < 0.95`): `--semantic-color-border-warning`
  - negative (`share ≥ 0.95`): `--semantic-color-border-negative`
- The popover's window dots use one fixed identity colour per window from the context cost figure's data-viz palette (`[data-limits-dot][data-window]`), so rows stay distinct at the same thresholds:
  - 5-hour (`session`): `--semantic-color-background-fill-primary`
  - weekly: `--semantic-color-background-fill-data-viz-400` (teal)
  - monthly: `--semantic-color-background-fill-data-viz-700` (purple)
- Forced colours: `Highlight` with `forced-color-adjust: none` on the ring fill, bar fill and every window dot (selectors carry the same attribute specificity as the normal rules); tracks `CanvasText`; muted-ring mark `CanvasText`.
- Popup content with an `ok` answer mirrors the figures' popover `section`: header with `Popover.Title` (source label) and headline (`<used>`), a 4-unit-high SVG bar of the primary share in its colour on the secondary track, then a `dl` with for each window:
  - a row with its window's fixed-colour dot, the window label and `<used>`;
  - a reset row: "Resets", then `in <countdown> · <local time>` (or `now · <local time>` or "Starts on first request"), formatted inside the message catalog (5-hour: clock; weekly/monthly: weekday, day, month and clock in the Pi language's formats).
- Popup content is `<div data-limits-sources>` with one `[data-limits-source="<provider id>"]` per listed provider, active first. A provider with an `ok` answer draws the details `section`; `unavailable`/`error`/`untracked`/loading answers draw a section with header `Popover.Title` (source for server answers, listed provider label for client/untracked/loading) and `<p data-limits-message>`. Adjacent sources get a `--semantic-color-border-secondary` divider (`CanvasText` in forced colours); if no provider is listed and none is active, the popover shows "No model provider selected".
- `[data-limits-details]` is the flex column with the small gap, mirroring the figures' `.section`; the popup holds the font, tabular numerals and minimum width. `[data-limits-mark]` in the muted ring uses `--semantic-color-text-secondary`.
- A muted ring (`[data-limits-muted]`) is the empty track plus an SVG text mark: `!` for `unavailable`/`error`, `–` for `untracked`/no provider.

## Page behaviour

- Fetch the active provider on provider selection/mount, on `visibilitychange` to visible, every 60 s while visible, and when the popover opens; each new fetch aborts the previous one; cleanup clears the timers, listener and request. The provider id is sent as `?provider=<id>`. The popover additionally fetches every other listed provider while open (same polling/visibility/abort rules).
- While the provider selection or the first answer for that provider is still loading, the slot shows the non-interactive placeholder (`[data-umarahzamy-limits-placeholder]`, `aria-hidden`, same 24 px / 40 px box) with the empty track ring, so the icon is present from first paint.
- Once settled, the button always renders: `ok` shows the snapshot ring; `unavailable`/`error` shows the muted `!` ring; `untracked` or no selected provider shows the muted `–` ring; hovering/clicking explains the state.
- An `error` answer or failed refresh (network/HTTP/malformed) keeps the last good snapshot if there is one; `unavailable` replaces it; a provider change resets to the loading placeholder for the new provider.
- A 15 s ticker updates `now`, recomputing the button's countdown text and, when open, the popover's; the 60 s poll refreshes the percentages and reset instants.

## Tests and manual checks

`test/limits.test.ts` covers clamping, semantic bands (80/95 thresholds), countdown wording, live OpenCode payload mapping, malformed OpenCode payloads, bearer header, missing/expired/invalid/no-subscription/forbidden/HTTP/network/timeout (fetch and body read)/malformed reasons, and that keys never appear in answers.
`test/keys.test.ts` covers login-shell-over-server-env precedence and fallback for empty/missing keys.
`test/vercel.test.ts` covers active/idle/Plus Token Pass mapping, granted fallback, clamping, numeric-string amounts, null balance/no subscription/malformed bodies, 401/402/403/500 classification, bearer header, timeouts/network, key non-leakage, and provider-kind/source mapping.

Manual checks in a running Pi Roam:

1. In an OpenCode Go session, the ring follows that session's chosen provider; on a project/start screen it follows the nearest default provider. With a valid key, it shows the 5-hour share and the popover lists all source windows; with an expired key it shows a muted `!` ring and "OpenCode Go: API key expired — create a new key in OpenCode Console" on hover and in the popover.
2. With two listed providers (e.g. OpenCode Go with no subscription and Vercel Token Pass active), the ring/hover stay on the session/default provider while the popover lists both sections, active first, each showing its limits or handled problem. A provider with no limits source (e.g. Radius) shows a muted `–` ring and "Limits are not tracked for this provider"; Vercel AI Gateway without a signed-in key shows "Vercel Token Pass: No API key — sign in to the model provider".
3. Hovering or keyboard-focusing shows the tooltip with source, used share and reset countdown; the fill matches the context meter colours at low, ≥80% and ≥95% values.
4. Clicking opens the popover listing the source's windows and resets (or the problem); Back/Escape click-outside close it.
5. The ring stays visible before Inbox in expanded, collapsed and drawer rails, and the empty track shows while the first answer is in flight.
