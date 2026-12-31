# Repository rules

## Identity

- Plugin id: `umarahzamy.limits`
- Title: `Limits`
- Requires: `pi.coding`, `pi.providers`
- Source: `git:github.com/umarahzamy/pi-roam-limits`
- Server keys: resolved on each fetch through the documented `ModelProvider.authorize` server interface (`pi.providers`) using `thingAs(self, ModelProvider)` and the server root context; only `auth.apiKey` is used, in memory, for the fixed source endpoint; never logged, never sent to the page, never read from private provider/secrets tables. The key saved by Add provider is the single credential for chat and limits.

## Files

- `contract.ts` — `LimitsWindowKind`, `LimitsWindow`, `LimitsSnapshot`, `LimitsAnswer` (the usage route's answer).
- `sources.ts` — source descriptors (id, label, env var, key console, plan label, covered provider types) and provider-kind mapping; shared by server and page.
- `limits-auth.ts` — `providerAuthFailure`: maps `ModelProvider.authorize` errors to value-free limits reasons.
- `limits-fetch.ts` — shared fetch types, error-body inspection and auth/subscription classification helpers (no provider text is surfaced verbatim).
- `limits-format.ts` — pure helpers: `clampPercent`, `semanticOf` (context meter thresholds), `countdown`.
- `limits-source.ts` — the OpenCode Go adapter: `parseOpenCodeGoUsage`, `classifyOpenCodeFailure`, `fetchOpenCodeGoUsage`.
- `limits-vercel.ts` — the Vercel Token Pass adapter: `parseVercelTokenPassCredits`, `classifyVercelFailure`, `fetchVercelTokenPassCredits`.
- `server.ts` — the usage route (`GET /x/umarahzamy.limits/usage?provider=<provider thing id>`) mapping the provider's thing kind to its source, resolving the provider's request auth via `ModelProvider.authorize`, with per-provider-and-source 15 s snapshot cache, 5 min unavailable cache and in-flight sharing.
- `web.tsx` — the page hold: adopted stylesheet, rail-foot slot observer, provider selection (open chat's main conversation choice, else nearest defaults / first offered), ring button (snapshot or muted problem/untracked ring), hover tooltip and popover details.
- `messages.ts` — English labels, problem wording and countdown/percentage formatting.
- `plugin.ts` — plugin name factory; no imports from the plugin.
- `test/limits.test.ts` — pure tests for formatting, thresholds, OpenCode parsing/classification/fetching.
- `test/auth.test.ts` — pure tests for mapping provider auth failures to limits reasons.
- `test/vercel.test.ts` — pure tests for Vercel credits parsing/classification/fetching, plus provider-kind/source mapping.
- `docs/limits-contract.md` — route, source mapper, DOM anchors, CSP and popup contract.

## Stable contracts

- Route: `GET /x/umarahzamy.limits/usage?provider=<provider thing id>` (private; the page fetches it with `Authorization: Bearer <PAGE_SIGN_IN_STORAGE token>`; `?fresh` skips the server cache). The server reads the provider thing's kind via `Things.kindOf`, takes its `pi.providers.<type>` suffix and maps the provider type to a source; unknown providers answer `{ kind: "untracked", provider }`. A good answer is cached 15 s per source, `unavailable` 5 min, errors not cached. Answer JSON is `LimitsAnswer`:
  - `{ kind: "ok", snapshot: { source, sourceLabel, windows, checkedAt } }`, each window `{ kind, label, usedPercent, resetsAt }` with `resetsAt: string | null`.
  - `{ kind: "unavailable", source, sourceLabel, reason }` — missing key (`missing-key`), expired key (`expired-key`), invalid key (`invalid-key`), no active subscription (`no-subscription`), forbidden/key can't read usage (`forbidden`).
  - `{ kind: "error", source, sourceLabel, reason }` — `timeout`, `network`, `http-<status>`, `malformed`, or Vercel's `balance-unavailable`.
  - Vercel's `unavailable` reasons also include `no-token-pass` (HTTP 402 without Token Pass data).
  - `{ kind: "untracked", provider }` — provider has no limits source.
- OpenCode Go mapper (`limits-source.ts`):
  - Endpoint `GET https://opencode.ai/zen/go/v1/usage`, header `authorization: Bearer <OPENCODE_API_KEY>`.
  - `usage.rolling` → `{ kind: "session", label: "5-hour" }`, `usage.weekly` → `{ kind: "weekly", label: "Weekly" }`, `usage.monthly` → `{ kind: "monthly", label: "Monthly" }`, each `{ usedPercent, resetsAt }`; percent clamped 0–100; missing or malformed fields reject the whole answer (`malformed`).
  - 401 with `api_key_expired` (or "expired") → `expired-key`; other 401 → `invalid-key`; 403 mentioning subscription/plan/entitlement → `no-subscription`; other 403 → `forbidden`; other non-OK → `error` `http-<status>`.
- Vercel Token Pass mapper (`limits-vercel.ts`):
  - Endpoint `GET https://ai-gateway.vercel.sh/v1/credits`, header `authorization: Bearer <AI_GATEWAY_API_KEY>`.
  - `token_pass: null`/absent → `unavailable` `no-subscription`; `remaining: null` → `error` `balance-unavailable`; `token_pass.window` → `session` / `5-hour` (`used/limit`); monthly → `monthly` / `Monthly` with `(granted − remaining)/granted` (granted defaults to `window.limit × 5` since the window limit is 20% of the monthly grant); Token Pass has no weekly window; `granted === 0` → `no-subscription`; numeric strings accepted; invalid date strings → `malformed` (null/empty → no reset); `balance` and `total_used` are never parsed into the snapshot.
  - HTTP 402 is accepted and parsed like 200 (a team with zero AI Gateway credit can still have an active Token Pass); a 402 without a parsable Token Pass answers `unavailable` `no-token-pass`. 401 expired/invalid like OpenCode; 403 "no active ... subscription/token pass" → `no-subscription`, other 403 (including Token Pass-scoped keys that can't read `/v1/credits`) → `forbidden`; others → `error` `http-<status>`.
- Thresholds and colours (`semanticOf`, `STYLE` in `web.tsx`):
  - The ring and the primary window bar mirror the chat context meter: neutral below 80% (`--semantic-color-background-fill-primary`), warning from 80% (`--semantic-color-border-warning`), negative from 95% (`--semantic-color-border-negative`).
  - The popover's window dots use one fixed colour per window (`[data-limits-dot][data-window]`), like the context cost figure: `session` → `--semantic-color-background-fill-primary`, `weekly` → `--semantic-color-background-fill-data-viz-400` (teal), `monthly` → `--semantic-color-background-fill-data-viz-700` (purple).
  - Forced colours use `Highlight`/`CanvasText` with `forced-color-adjust: none`.
- DOM contracts (Pi Roam 1.12):
  - Coding rail foot: `[data-coding-rail-foot]`; built-in Inbox entry: `[data-coding-inbox-entry]`; collapse control `[data-coding-rail-collapse]`.
  - Inserted slot: `<span data-umarahzamy-limits-host>` before the foot's Inbox entry (fallback: before the collapse control, else appended); removed on unmount.
  - Slot style: adopted stylesheet `[data-umarahzamy-limits-host] { display: contents; }`.
  - Built-in hooks rendered by the plugin: trigger `[data-umarahzamy-limits]` (state `[data-limits-state="ok"|"unavailable"|"error"|"untracked"]`), ring `[data-umarahzamy-limits-ring]` and muted ring `[data-limits-muted]` with mark `[data-limits-mark]`, placeholder `[data-umarahzamy-limits-placeholder]`, popup `[data-umarahzamy-limits-popup]`, all-listed container `[data-limits-sources]` with one `[data-limits-source="<provider id>"]` per listed provider, rows `[data-limits-row="<kind>"]` / `[data-limits-reset="<kind>"]`, problem/loading message `[data-limits-message]`.
  - The page hold removes the MutationObserver and the inserted slot on unmount.
- Behaviour:
  - Provider selection: the route comes from `useRoute` (`/v1/web/kit`): target/at routes use `route.target.workspace`; home/unknown routes resolve Pi's real workspace id via `useWorkspace(PI_WORKSPACE, ["info"])` (the `""` sentinel is never passed to defaults/models hooks). A session workspace (`useSessionAgent` ready) uses its main conversation's `ConversationChoice` model provider, falling back to its nearest session defaults or first offered provider; a non-session workspace uses `useNearestDefaults`, falling back to `useSessionModels(..., "new")` first offered provider.
  - Ring/primary = the `session` window, else the first window; the ring and hover stay tied to the active (session/default) provider and are always rendered once settled: placeholder (`aria-hidden`, empty track) while selection/usage loads; muted ring with `!` for unavailable/error and `–` for untracked/no provider. The popover lists every provider listed at the workspace (`useSessionModels` rows, active provider first, active included even if missing from rows): each section shows its limits details or its handled problem/untracked/loading message; other providers are fetched only while the popover is open (60 s poll + visibility refresh) and client errors keep the last good snapshot on refresh.
  - The button's `aria-label` and an Elanor `Tooltip` carry the source, window, used share and reset countdown ("resets in …", "resets now", or "starts on first request"); pressing opens a `Popover` (`usePopup`) with the source label, primary share and bar, and a row plus "Resets" line (countdown plus local time, or "Starts on first request") for each window.
  - Reset time shows countdown (at most two units) plus local clock (5-hour) or weekday/day/month and clock (weekly, monthly), formatted inside the message catalog so the Pi language's formats apply.
  - Refresh on provider change/mount, on `visibilitychange` to visible, every 60 s while visible, and when the popover opens; a failed `error` refresh keeps the last good snapshot; `unavailable` replaces it; an open popover stays open showing the new answer/problem. Until the first request settles, an `aria-hidden` placeholder (`[data-umarahzamy-limits-placeholder]`, same 24 px / narrow 40 px box) shows the empty track ring (`LimitsRing` at 0%).
  - A 15 s ticker recomputes the countdown text; the rail button's fill and touch sizes mirror `rail.module.css` through rules scoped to `[data-umarahzamy-limits-host] > [data-icon-button]`.
  - Keys: the server resolves the provider thing's request auth through `ModelProvider.authorize` (`thingAs(self, ModelProvider)` under the server root); only `auth.apiKey` is passed to the fixed usage HTTP request. Provider auth failures map to value-free unavailable/error reasons (`missing-key`, `key-failed`, `sign-in-again`, `configured-provider`, `provider-auth`, `timeout`).
- Adding a source: add a descriptor in `sources.ts` (env var, covered provider types) and an adapter (or branch in `server.ts`) answering the same `LimitsAnswer`; the page is source-agnostic.

## Constraints

- Do not modify `pi.coding` or other built-ins; work through the DOM anchors and public web APIs above (`useRoute`, `useWorkspace`, `useSessionAgent`, `useMainConversation`, `ConversationChoice`, `useNearestDefaults`, `useSessionModels`).
- No inline styles or `<style>` elements (Pi's CSP); use the adopted stylesheet and SVG presentation attributes only. Forced-colour rules must match the normal rules' selector specificity and set `forced-color-adjust: none` with `Highlight`.
- Never send a provider API key or the page's sign-in token to the wrong side, log them, or put them in an error/reason: the page sends only its own Bearer token to Pi's route; the server sends only the provider's resolved API key to its fixed source endpoint; provider error text is only classified, never copied into answers or logs. Never read `pi.providers` private tables or `EncryptedValueStore` directly.
- Keep the route path, answer shape, source mappers and DOM hooks stable; update README/docs and bump versions for behavior changes.
- Keep the MutationObserver disconnect, slot removal and fetch abort cleanup; no leaked DOM nodes or timers on unmount.

## Checks

Use Node >= 26.15.1 (the shell default may be older):

```sh
PATH="$HOME/.local/share/pi/install/current/node/bin:$PATH" npm test
PATH="$HOME/.local/share/pi/install/current/node/bin:$PATH" npm run check
```

`npm test` runs `test/*.test.ts`; `npm run check` runs TypeScript, Biome with warnings as errors, and `pi-roam plugin check .`. For UI changes, smoke test in a running Pi Roam: the ring appears before Inbox in expanded, collapsed and drawer rails; it follows the active session's provider and the default provider without a chat; hover shows the reset tip or problem; clicking opens the popover with all source windows (or the problem message); expired/invalid/missing keys, no subscription, untracked providers and failures show the muted ring and explain themselves.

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

- Stop before changing the route path, answer shape further, or a source mapper's endpoint/field mapping without a person asking.
- Stop if Pi Roam changes the rail foot DOM (`[data-coding-rail-foot]`, `[data-coding-inbox-entry]`, `[data-coding-rail-collapse]`), the session/provider hooks, or the popover/context-meter tokens, or if OpenCode/Vercel change their usage endpoints' shapes.
- Do not add other metrics (tokens, cost, totals) without a person asking; this plugin is limits only.
- Do not force-push or rewrite history.
