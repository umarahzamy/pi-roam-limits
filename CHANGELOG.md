# Changelog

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
