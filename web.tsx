// The limits plugin on the page: a page hold inserts a slot before the coding rail's Inbox entry and portals a ring
// into it. The ring fills with the OpenCode Go 5-hour used share in the chat context meter's colours (brand blue,
// warning from 80%, negative from 95%); hovering shows an Elanor tooltip with the reset countdown and pressing opens
// a popover in the same shape as the chat figures: a title with the share, a bar, and rows for the 5-hour, weekly and
// monthly limits with their reset times. Each window's dot keeps its own colour (5-hour brand blue, weekly and
// monthly two of the context cost figure's data-viz colours), so the three rows never look alike even at the same
// threshold. While the first answer is on its way an empty track ring holds the slot; once it settles, nothing shows
// if there is no answer (no key, no subscription, or the fetch failed). The page's fetch carries the tab's Bearer
// sign-in token: Pi Roam's routes have no cookies.

import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import { defineFacet, PAGE_SIGN_IN_STORAGE, SIGN_IN_STORAGE, Translations } from "@earendil-works/pi-roam/v1";
import { createPortal, Popover, pageHold, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { LimitsAnswer, LimitsSnapshot } from "./contract.ts";
import { clampPercent, countdown, type LimitsSemantic, semanticOf } from "./limits-format.ts";
import { messages } from "./messages.ts";
import { limitsPlugin } from "./plugin.ts";

/** Where the server's usage route lives. */
const USAGE_PATH = limitsPlugin.route("usage");

/** How often the page asks the server for the limits while it is visible. */
const POLL_MS = 60_000;

/** How often the countdown's "now" is recomputed (the fetch keeps its own, slower pace). */
const TICK_MS = 15_000;

/** The ring's SVG: 16 units square, the arc on radius 5.5. */
const RING_RADIUS = 5.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** The injected slot in the coding rail's foot, and the built-in elements it sits between. */
const HOST_ATTR = "data-umarahzamy-limits-host";
const FOOT_SELECTOR = "[data-coding-rail-foot]";
const INBOX_SELECTOR = "[data-coding-inbox-entry]";
const COLLAPSE_SELECTOR = "[data-coding-rail-collapse]";

/**
 * The plugin's adopted stylesheet: the slot takes no box; the rail button keeps the rail's own fill and touch sizes
 * (the built-in rules are direct-child selectors, which the span stops matching) and the loading placeholder takes the
 * same box, so the ring never shifts the foot; the ring and bar use the chat context meter's tokens; the popover
 * follows the chat figures' popover (secondary figures, a coloured bar, rows with dots and tabular numerals).
 */
const STYLE = `
[${HOST_ATTR}] { display: contents; }

[${HOST_ATTR}] > [data-icon-button]::before {
	inline-size: var(--semantic-dimension-size-small);
	block-size: var(--semantic-dimension-size-small);
}

[data-umarahzamy-limits-placeholder] {
	display: inline-flex;
	flex: none;
	align-items: center;
	justify-content: center;
	inline-size: var(--semantic-dimension-size-small);
	block-size: var(--semantic-dimension-size-small);
}

@media (width < 48rem) {
	[${HOST_ATTR}] > [data-icon-button] {
		block-size: var(--semantic-dimension-size-medium);
		inline-size: var(--semantic-dimension-size-medium);
	}
	[data-umarahzamy-limits-placeholder] {
		inline-size: var(--semantic-dimension-size-medium);
		block-size: var(--semantic-dimension-size-medium);
	}
}

[data-umarahzamy-limits-ring] {
	display: block;
	inline-size: var(--semantic-dimension-size-icon);
	block-size: var(--semantic-dimension-size-icon);
	overflow: visible;
}
[data-umarahzamy-limits-ring] [data-limits-track] { stroke: var(--semantic-color-background-fill-secondary); }
[data-umarahzamy-limits-ring] [data-limits-fill][data-semantic="neutral"] { stroke: var(--semantic-color-background-fill-primary); }
[data-umarahzamy-limits-ring] [data-limits-fill][data-semantic="warning"] { stroke: var(--semantic-color-border-warning); }
[data-umarahzamy-limits-ring] [data-limits-fill][data-semantic="negative"] { stroke: var(--semantic-color-border-negative); }

[data-umarahzamy-limits-popup] {
	min-inline-size: calc(5 * var(--semantic-dimension-size-x-large));
	font: var(--semantic-typography-ui-secondary);
	letter-spacing: var(--semantic-typography-ui-secondary-letter-spacing);
	font-variant-numeric: tabular-nums;
}
[data-limits-details] {
	display: flex;
	flex-direction: column;
	gap: var(--semantic-dimension-space-gap-small);
}
[data-umarahzamy-limits-popup] [data-limits-head] {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: var(--semantic-dimension-space-gap-medium);
}
[data-umarahzamy-limits-popup] [data-limits-headline] {
	flex: none;
	font: var(--semantic-typography-heading-app-6);
	letter-spacing: var(--semantic-typography-heading-app-6-letter-spacing);
	font-variant-numeric: tabular-nums;
}
[data-umarahzamy-limits-popup] [data-limits-bar] {
	display: block;
	inline-size: 100%;
	block-size: var(--semantic-dimension-size-xxx-small);
}
[data-umarahzamy-limits-popup] [data-limits-bar-track] { fill: var(--semantic-color-background-fill-secondary); }
[data-umarahzamy-limits-popup] [data-limits-bar-fill][data-semantic="neutral"] { fill: var(--semantic-color-background-fill-primary); }
[data-umarahzamy-limits-popup] [data-limits-bar-fill][data-semantic="warning"] { fill: var(--semantic-color-border-warning); }
[data-umarahzamy-limits-popup] [data-limits-bar-fill][data-semantic="negative"] { fill: var(--semantic-color-border-negative); }
[data-umarahzamy-limits-popup] [data-limits-rows] {
	display: flex;
	flex-direction: column;
	gap: var(--semantic-dimension-space-gap-x-small);
	margin: 0;
}
[data-umarahzamy-limits-popup] [data-limits-rows] > div {
	display: flex;
	align-items: center;
	gap: var(--semantic-dimension-space-gap-small);
}
[data-umarahzamy-limits-popup] [data-limits-rows] dt {
	display: flex;
	flex: 1;
	align-items: center;
	gap: var(--semantic-dimension-space-gap-small);
	color: var(--semantic-color-text-secondary);
}
[data-umarahzamy-limits-popup] [data-limits-rows] dd {
	margin: 0;
	color: var(--semantic-color-text-primary);
}
[data-umarahzamy-limits-popup] [data-limits-dot] {
	flex: none;
	inline-size: var(--semantic-dimension-size-xx-small);
	block-size: var(--semantic-dimension-size-xx-small);
	border-radius: var(--semantic-dimension-radius-full);
}
[data-umarahzamy-limits-popup] [data-limits-dot][data-window="session"] {
	background: var(--semantic-color-background-fill-primary);
}
[data-umarahzamy-limits-popup] [data-limits-dot][data-window="weekly"] {
	background: var(--semantic-color-background-fill-data-viz-400);
}
[data-umarahzamy-limits-popup] [data-limits-dot][data-window="monthly"] {
	background: var(--semantic-color-background-fill-data-viz-700);
}
[data-umarahzamy-limits-popup] [data-limits-reset] { margin-block-end: var(--semantic-dimension-space-gap-small); }
[data-umarahzamy-limits-popup] [data-limits-reset]:last-child { margin-block-end: 0; }

@media (forced-colors: active) {
	[data-umarahzamy-limits-ring] [data-limits-track] { stroke: CanvasText; }
	[data-umarahzamy-limits-ring] [data-limits-fill][data-semantic] { stroke: Highlight; forced-color-adjust: none; }
	[data-umarahzamy-limits-popup] [data-limits-bar-track] { fill: CanvasText; }
	[data-umarahzamy-limits-popup] [data-limits-bar-fill][data-semantic] { fill: Highlight; forced-color-adjust: none; }
	[data-umarahzamy-limits-popup] [data-limits-dot][data-window] { background: Highlight; forced-color-adjust: none; }
}
`;

/** Adopts the plugin's stylesheet for the page hold's life and answers what removes it. */
function adoptStyle(): () => void {
	const sheet = new CSSStyleSheet();
	sheet.replaceSync(STYLE);
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	return () => {
		document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
	};
}

/** Whether a rail foot is laid out (a hidden copy for the other width isn't the one to attach to). */
function isShown(element: HTMLElement): boolean {
	return typeof element.checkVisibility === "function" ? element.checkVisibility() : element.isConnected;
}

/** The tab's sign-in token, as Pi Roam's page keeps it for its HTTP requests (no cookie). */
function pageToken(): string | null {
	return sessionStorage.getItem(PAGE_SIGN_IN_STORAGE) ?? localStorage.getItem(SIGN_IN_STORAGE);
}

/** The usage answer, fetched on mount, when the page becomes visible again and every minute; a last good snapshot
 * stays through a failed refresh, and an unavailable answer (no key, refused key) clears it. `settled` turns true once
 * the first attempt has an outcome, so the loading ring shows only while that first request is in flight. */
function useUsage(): {
	readonly snapshot: LimitsSnapshot | undefined;
	readonly settled: boolean;
	readonly refresh: () => void;
} {
	const [state, setState] = useState<{ readonly snapshot: LimitsSnapshot | undefined; readonly settled: boolean }>({
		snapshot: undefined,
		settled: false,
	});
	const running = useRef<AbortController | undefined>(undefined);
	const refresh = useCallback(() => {
		const token = pageToken();
		if (token === null) {
			setState({ snapshot: undefined, settled: true });
			return;
		}
		running.current?.abort();
		const controller = new AbortController();
		running.current = controller;
		void (async () => {
			try {
				const response = await fetch(USAGE_PATH, {
					headers: { accept: "application/json", authorization: `Bearer ${token}` },
					signal: controller.signal,
				});
				if (controller.signal.aborted) return;
				if (!response.ok) {
					setState((last) => ({
						snapshot: response.status === 401 || response.status === 403 ? undefined : last.snapshot,
						settled: true,
					}));
					return;
				}
				const answer = (await response.json()) as LimitsAnswer;
				if (controller.signal.aborted) return;
				setState((last) => ({
					snapshot:
						answer.kind === "ok" ? answer.snapshot : answer.kind === "unavailable" ? undefined : last.snapshot,
					settled: true,
				}));
			} catch {
				// A failed refresh keeps what showed; with nothing yet the ring stays hidden.
				if (!controller.signal.aborted) setState((last) => ({ snapshot: last.snapshot, settled: true }));
			}
		})();
	}, []);
	useEffect(() => {
		refresh();
		const timer = window.setInterval(() => {
			if (!document.hidden) refresh();
		}, POLL_MS);
		const visible = () => {
			if (!document.hidden) refresh();
		};
		document.addEventListener("visibilitychange", visible);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", visible);
			running.current?.abort();
		};
	}, [refresh]);
	return { snapshot: state.snapshot, settled: state.settled, refresh };
}

/** The 5-hour limit as a ring: the used share filled from the top, in the context meter's colour band. */
function LimitsRing({ percent, semantic }: { readonly percent: number; readonly semantic: LimitsSemantic }) {
	const share = clampPercent(percent) / 100;
	return (
		<svg aria-hidden="true" data-umarahzamy-limits-ring="" viewBox="0 0 16 16">
			<circle cx="8" cy="8" data-limits-track="" fill="none" r={RING_RADIUS} strokeWidth="2" />
			{share > 0 ? (
				<circle
					cx="8"
					cy="8"
					data-limits-fill=""
					data-semantic={semantic}
					fill="none"
					r={RING_RADIUS}
					strokeDasharray={RING_CIRCUMFERENCE}
					strokeDashoffset={RING_CIRCUMFERENCE * (1 - share)}
					strokeLinecap="round"
					strokeWidth="2"
					transform="rotate(-90 8 8)"
				/>
			) : null}
		</svg>
	);
}

/** The popover's content: the source and 5-hour share, its bar, then each window's share and reset. */
function LimitsDetails({ snapshot, now }: { readonly snapshot: LimitsSnapshot; readonly now: number }) {
	const { t } = useMessages(messages);
	const session = snapshot.windows.find((window) => window.kind === "session") ?? snapshot.windows[0];
	const sessionPercent = session === undefined ? 0 : clampPercent(session.usedPercent);
	return (
		<section data-limits-details="">
			<header data-limits-head="">
				<Popover.Title>{snapshot.sourceLabel}</Popover.Title>
				<span data-limits-headline="">{t("used", sessionPercent)}</span>
			</header>
			<svg aria-hidden="true" data-limits-bar="" preserveAspectRatio="none" viewBox="0 0 100 4">
				<rect data-limits-bar-track="" height="4" rx="2" width="100" />
				{sessionPercent > 0 ? (
					<rect
						data-limits-bar-fill=""
						data-semantic={semanticOf(sessionPercent)}
						height="4"
						rx="2"
						width={sessionPercent}
					/>
				) : null}
			</svg>
			<dl data-limits-rows="">
				{snapshot.windows.map((window) => {
					const percent = clampPercent(window.usedPercent);
					const until = countdown(Date.parse(window.resetsAt), now);
					return (
						<Fragment key={window.kind}>
							<div data-limits-row={window.kind}>
								<dt>
									<span aria-hidden="true" data-limits-dot="" data-window={window.kind} />
									{window.label}
								</dt>
								<dd>{t("used", percent)}</dd>
							</div>
							<div data-limits-reset={window.kind}>
								<dt>{t("resets")}</dt>
								<dd>{t("resetAt", until, window.resetsAt, window.kind !== "session")}</dd>
							</div>
						</Fragment>
					);
				})}
			</dl>
		</section>
	);
}

/** The rail's ring button and popover, drawn into the injected slot. */
function LimitsButton() {
	const { t } = useMessages(messages);
	const { snapshot, settled, refresh } = useUsage();
	const popup = usePopup();
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
		return () => window.clearInterval(timer);
	}, []);
	useEffect(() => {
		if (popup.open) refresh();
	}, [popup.open, refresh]);
	// A cleared snapshot (no key, refused key) closes an open popover, so a later answer doesn't reopen it.
	useEffect(() => {
		if (snapshot === undefined && popup.open) popup.onOpenChange(false);
	}, [snapshot, popup]);
	if (snapshot === undefined) {
		// While the first answer is on its way, an empty track ring holds the slot (the context meter's own loading
		// look); without an answer after that, nothing shows.
		if (!settled) {
			return (
				<span aria-hidden="true" data-umarahzamy-limits-placeholder="">
					<LimitsRing percent={0} semantic="neutral" />
				</span>
			);
		}
		return null;
	}
	const session = snapshot.windows.find((window) => window.kind === "session") ?? snapshot.windows[0];
	if (session === undefined) return null;
	const percent = clampPercent(session.usedPercent);
	const until = countdown(Date.parse(session.resetsAt), now);
	return (
		<Popover.Root popup={popup}>
			<Tooltip.Root>
				<Popover.Trigger
					render={
						<Tooltip.Trigger
							render={
								<IconButton
									aria-label={t("buttonLabel", session.label, percent, until)}
									data-umarahzamy-limits=""
									density="compact"
								/>
							}
						>
							<LimitsRing percent={percent} semantic={semanticOf(percent)} />
						</Tooltip.Trigger>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner side="top" sideOffset={4}>
						<Tooltip.Popup data-umarahzamy-limits-tip="">{t("tip", percent, until)}</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
			<Popover.Portal>
				<Popover.Positioner align="start" side="top" sideOffset={4}>
					<Popover.Popup data-umarahzamy-limits-popup="">
						<LimitsDetails now={now} snapshot={snapshot} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** The page hold: adopts the stylesheet, keeps the slot before the coding rail's Inbox entry, portals the ring into it. */
function LimitsHold() {
	const [slot, setSlot] = useState<HTMLElement>();
	useEffect(adoptStyle, []);
	useEffect(() => {
		const host = document.createElement("span");
		host.setAttribute(HOST_ATTR, "");
		let current: HTMLElement | undefined;
		const place = () => {
			const feet = [...document.querySelectorAll<HTMLElement>(FOOT_SELECTOR)];
			const foot = feet.find(isShown) ?? feet[0];
			if (foot === undefined) {
				host.remove();
				if (current !== undefined) {
					current = undefined;
					setSlot(undefined);
				}
				return;
			}
			const children = [...foot.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
			const anchor =
				children.find((child) => child.matches(INBOX_SELECTOR)) ??
				children.find((child) => child.matches(COLLAPSE_SELECTOR)) ??
				null;
			if (host.parentElement !== foot || host.nextElementSibling !== anchor) foot.insertBefore(host, anchor);
			if (current !== host) {
				current = host;
				setSlot(host);
			}
		};
		place();
		const observer = new MutationObserver(place);
		observer.observe(document.body, { childList: true, subtree: true });
		return () => {
			observer.disconnect();
			host.remove();
		};
	}, []);
	return slot === undefined ? null : createPortal(<LimitsButton />, slot);
}

export default defineFacet((_host, self) => {
	pageHold(self, LimitsHold);
	self.contribute(Translations, messages.translations);
});
