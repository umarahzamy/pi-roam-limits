# Limits reference

## Overview

The plugin adds a small ring before the coding rail's Inbox entry showing the OpenCode Go 5-hour used share. Hovering shows the share and reset countdown; pressing opens a popover with the 5-hour, weekly and monthly limits and their reset times. It is read-only: one server route reads OpenCode Go's usage endpoint with the server's `OPENCODE_API_KEY`, and the page holds the ring in the rail foot.

## Server route

`GET /x/umarahzamy.limits/usage` (not public; Pi Roam routes have no cookies, so the page fetches it with `Authorization: Bearer <token>`, the tab's `sessionStorage[PAGE_SIGN_IN_STORAGE]` token, else `localStorage[SIGN_IN_STORAGE]`). `?fresh` skips the in-memory cache; a good answer is cached 15 s, an `unavailable` answer 5 min (the key only changes on a restart), errors are not cached, and concurrent requests share one fetch.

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
// unavailable (no key, or the endpoint refused the key: 401/403)
{ "kind": "unavailable", "reason": "missing-key" }
// error (timeout, network, other HTTP status, or malformed body)
{ "kind": "error", "reason": "timeout" }
```

- `OPENCODE_API_KEY` is read on each server fetch; it never appears in the answer, an error reason or a log. A missing key makes no request.
- Timeout is 10 s (`AbortSignal.timeout`); `signal.aborted` after a fetch rejection is reported as `timeout`, otherwise `network`.
- An `error` answer isn't cached; the page keeps showing its last good snapshot. An `unavailable` answer clears it.

## OpenCode Go adapter

`limits-source.ts` calls `GET https://opencode.ai/zen/go/v1/usage` with `authorization: Bearer ${OPENCODE_API_KEY}` and `accept: application/json`.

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
- `401`/`403` becomes `unavailable` (no OpenCode Go subscription or a bad key); other non-OK statuses become `error` with `http-<status>`.

A second source is another adapter answering the same `LimitsAnswer`; the page draws `sourceLabel` and every window in order, and uses the `session` window (else the first) for the ring.

## Rail slot and DOM contract

- The plugin is a `pageHold`: it mounts with the page, adopts one `CSSStyleSheet` into `document.adoptedStyleSheets`, and observes `document.body` child changes.
- Anchor: the coding rail's foot `[data-coding-rail-foot]`. If several exist (one hidden for the other width), the one `checkVisibility()` reports shown is used, else the first.
- Inserted slot: `<span data-umarahzamy-limits-host>` before the foot's `[data-coding-inbox-entry]`; if there is no Inbox entry, before `[data-coding-rail-collapse]`, else appended. The slot is re-inserted when React removes or moves it; the observer re-checks on each child change.
- Slot CSS: `[data-umarahzamy-limits-host] { display: contents; }`, so the portaled button sits in the foot's own flex row/column (expanded row, collapsed column, phone drawer) with the built-in gap.
- Unmount: observer disconnected, slot removed, stylesheet removed, page fetch aborted.

## Ring, colours and popup

- Trigger: Elanor `IconButton` (`density="compact"`) rendered through `Popover.Trigger` and `Tooltip.Trigger`, with `data-umarahzamy-limits` and `aria-label` (`<label> limit: <used>, resets in <countdown>` / `resets now`). Hover and keyboard focus show Elanor's `Tooltip` (`[data-umarahzamy-limits-tip]`, `<used> · resets in <countdown>` or `resets now`); there is no native `title`.
- Because the button is inside the injected span, the stylesheet repeats the rail's direct-child sizing: `[data-umarahzamy-limits-host] > [data-icon-button]::before` is `--semantic-dimension-size-small`, and below 48rem the button is `--semantic-dimension-size-medium`.
- `Popover` comes from `@earendil-works/pi-roam/v1/web` with `usePopup`: Back/Forward close it; it is a page overlay while open; position `side="top"` `align="start"` `sideOffset={4}`.
- Ring SVG: 16×16 viewBox, radius 5.5, stroke width 2, track `--semantic-color-background-fill-secondary`, fill arc rotated to start at the top (`transform="rotate(-90 8 8)"`), `stroke-dasharray = 2πr`, `stroke-dashoffset = 2πr × (1 − used/100)` set as attributes (no inline styles).
- The ring and the 5-hour bar mirror the chat context meter's threshold colours (`plugins/transcript/figures.tsx`, `figures.module.css` and Elanor's `Meter`):
  - neutral (`share < 0.8`): `--semantic-color-background-fill-primary`
  - warning (`0.8 ≤ share < 0.95`): `--semantic-color-border-warning`
  - negative (`share ≥ 0.95`): `--semantic-color-border-negative`
- The popover's window dots use one fixed identity colour per window from the context cost figure's data-viz palette (`[data-limits-dot][data-window]`), so rows stay distinct at the same thresholds:
  - 5-hour (`session`): `--semantic-color-background-fill-primary`
  - weekly: `--semantic-color-background-fill-data-viz-400` (teal)
  - monthly: `--semantic-color-background-fill-data-viz-700` (purple)
- Forced colours: `Highlight` with `forced-color-adjust: none` on the ring fill, bar fill and every window dot (selectors carry the same attribute specificity as the normal rules); tracks `CanvasText`.
- Popup content mirrors the figures' popover `section`: header with `Popover.Title` (source label) and headline (`<used>`), a 4-unit-high SVG bar of the 5-hour share in its colour on the secondary track, then a `dl` with for each window:
  - a row with its window's fixed-colour dot, the window label and `<used>`;
  - a reset row: "Resets", then `in <countdown> · <local time>` (or `now · <local time>`), formatted inside the message catalog (5-hour: clock; weekly/monthly: weekday, day, month and clock in the Pi language's formats).
- `[data-limits-details]` is the flex column with the small gap, mirroring the figures' `.section`; the popup holds the font, tabular numerals and minimum width.

## Page behaviour

- Fetch on mount of the attached button, on `visibilitychange` to visible, every 60 s while visible, and when the popover opens; each new fetch aborts the previous one; cleanup clears the timers, listener and request.
- Before the first answer settles the slot shows the empty track ring placeholder described below; the real button replaces it in the same box.
- An `ok` answer sets the snapshot; `unavailable` or a 401/403 response clears it and closes an open popover (so a later answer doesn't reopen it); an `error` or failed fetch keeps the last good snapshot.
- The hook reports `settled`: false until the first request gets any response or fails. While not settled the slot renders a non-interactive placeholder (`[data-umarahzamy-limits-placeholder]`, `aria-hidden`, the same 24 px desktop / 40 px narrow box as the button) holding an empty track ring (`percent = 0`, no fill), so the icon is present from first paint like the context meter's loading track. Once settled without a snapshot, the button renders nothing (no permanent placeholder when there is no key).
- A 15 s ticker updates `now`, recomputing the button's countdown text and, when open, the popover's; the 60 s poll refreshes the percentages and reset instants.

## Tests and manual checks

`test/limits.test.ts` covers clamping, semantic bands (80/95 thresholds), countdown wording, live payload mapping, malformed payloads, bearer header, missing/unauthorized/HTTP/network/timeout (fetch and body read)/malformed reasons, and that the key never appears in the answer.

Manual checks in a running Pi Roam:

1. With `OPENCODE_API_KEY` in the server environment, the ring appears immediately before Inbox in the expanded sidebar and collapsed rail (and drawer on a phone width).
2. Hovering or keyboard-focusing shows the tooltip with the used share and reset countdown; the fill matches the context meter colours at low, ≥80% and ≥95% values.
3. Clicking opens the popover listing 5-hour, Weekly and Monthly with their resets; Back/Escape click-outside close it.
4. With the key removed and the server restarted, the ring does not appear.
