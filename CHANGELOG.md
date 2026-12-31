# Changelog

## [0.4.0]

### Changed

- Limits now resolves each provider's API key on the server through the documented `ModelProvider.authorize` server interface (`pi.providers`), using only the request-scoped `auth.apiKey` for the fixed vendor usage endpoint. The key stored by **Add provider** is the single credential for both chat and the ring; `OPENCODE_API_KEY` / `AI_GATEWAY_API_KEY` env vars and `pi.shell-env` following are no longer needed by this plugin.
- The usage cache is keyed per provider and source. Provider authorization failures are reported as handled states: missing/stopped key, key reading failed, sign-in again, customized provider configuration, provider auth failure, or timeout.
- Problem wording no longer names environment variables; it points to the model provider's settings or sign-in.

## [0.3.1]

### Fixed

- API keys (`OPENCODE_API_KEY`, `AI_GATEWAY_API_KEY`) are now followed from Pi's login shell environment (`pi.shell-env`) on the server, with the server's own environment as fallback. A key sourced from shell startup files (for example `~/.exports.sh` via `~/.bashrc`) takes effect without restarting Pi; changing the followed variable clears that source's cache so the next refresh uses the new key.

## [0.3.0]

### Added

- The popover lists every provider listed at the workspace (active provider first), each with its own limits details or its handled problem/untracked message, while the ring and hover tooltip stay tied to the session/default provider. Multiple sources such as OpenCode Go and Vercel Token Pass now show together; sections are separated by a border and fetched when the popover opens.

## [0.2.0]

### Added

- Vercel Token Pass source: the server reads `AI_GATEWAY_API_KEY` and `GET https://ai-gateway.vercel.sh/v1/credits`, mapping the active 5-hour `token_pass.window` and the monthly Token Pass allowance (`granted`/`remaining`, falling back to `window.limit × 5` since the window limit is 20% of the monthly grant) to the generic snapshot. Token Pass has no weekly window; ignored fields (`balance`, `total_used`) are never shown. HTTP 402 is parsed like 200 because a zero-credit team can still have an active Token Pass. A 403 (for example a Token Pass-scoped key that can't read `/v1/credits`) explains to use a standard AI Gateway key; `token_pass: null` says there is no active Token Pass; `remaining: null` is a retried balance error.
- The ring follows the model provider of the open chat's main conversation; without a chat session it follows the nearest session defaults at the current workspace, else the first offered provider there. Providers without a limits source show a muted ring explaining they aren't tracked.
- The ring stays visible after settling: missing, expired or invalid keys, no subscription, untracked providers and failures show a muted ring with a mark (`!` or `–`) and explain the problem in both the hover tooltip and the popover.
- OpenCode's 401/403 bodies are classified: a 401 with `api_key_expired` (or "expired") says the key expired and where to create a new one; other 401s say the key is invalid; a 403 mentioning a subscription/plan says there is no active OpenCode Go subscription; other 403s say the key can't read usage.

### Changed

- `GET /x/umarahzamy.limits/usage` takes `?provider=<provider thing id>`, maps the provider's thing kind (`pi.providers.<type>`) to its source, and caches per source. `unavailable`/`error` answers now include `source` and `sourceLabel`, and a provider with no tracked source answers `{ kind: "untracked", provider }`.
- Tooltips and accessible labels include the source and window name; windows without a reset instant say "Starts on first request". Unavailable answers no longer close an open popover, and a failed refresh still keeps the last good snapshot.

## [0.1.3]

### Changed

- While the first usage answer is in flight, the rail slot shows an empty track ring (the same 24 px / 40 px box as the button) instead of leaving the slot blank and popping the ring in; if the first answer is unavailable or fails, it still disappears.

## [0.1.2]

### Changed

- The popover's window dots use one fixed colour per window from Pi Roam's palette, as the context cost figure does: 5-hour brand blue, weekly data-viz 400 (teal), monthly data-viz 700 (purple). They no longer share the 5-hour colour or change with the 80%/95% thresholds; the ring and the 5-hour bar keep the context meter's threshold colours.

## [0.1.1]

### Fixed

- The page's usage fetch sends the tab's Bearer sign-in token, so the route answers instead of 401 and the ring shows.
- Button fill and phone touch sizes match the other rail-foot controls; the popover's sections have their gaps; forced-colours colours win over the semantic ones.
- An unavailable answer (no key or refused key) clears a shown snapshot and closes its popover; reset times follow the Pi language's formats, a body-read timeout says timeout, and the countdown refreshes while shown.

## [0.1.0]

### Added

- A ring before the coding rail's Inbox entry showing the OpenCode Go 5-hour used share in the chat context meter's colours, with a hover reset tip and a popover listing the 5-hour, weekly and monthly limits and their reset times.
