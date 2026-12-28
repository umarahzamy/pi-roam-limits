// The limits plugin on the page: a page hold inserts a slot before the coding rail's Inbox entry and portals a ring
// into it. The ring fills with the OpenCode Go 5-hour used share in the chat context meter's colours (brand blue,
// warning from 80%, negative from 95%); its hover title says when it resets, and a press opens a popover in the same
// shape as the chat figures: a title with the share, a bar, and rows for the 5-hour, weekly and monthly limits with
// their reset times. Nothing shows while the answer isn't there (no key, no subscription, or the first fetch failed).

import { IconButton } from "@earendil-works/elanor-react";
import { defineFacet, formatTime, Translations } from "@earendil-works/pi-roam/v1";
import { createPortal, Popover, pageHold, useMessages, usePopup } from "@earendil-works/pi-roam/v1/web";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { LimitsAnswer, LimitsSnapshot, LimitsWindowKind } from "./contract.ts";
import { clampPercent, countdown, type LimitsSemantic, semanticOf } from "./limits-format.ts";
import { messages } from "./messages.ts";
import { limitsPlugin } from "./plugin.ts";

/** Where the server's usage route lives. */
const USAGE_PATH = limitsPlugin.route("usage");

/** How often the page asks the server for the limits while it is visible. */
const POLL_MS = 60_000;

/** The ring's SVG: 16 units square, the arc on radius 5.5. */
const RING_RADIUS = 5.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** The injected slot in the coding rail's foot, and the built-in elements it sits between. */
const HOST_ATTR = "data-umarahzamy-limits-host";
const FOOT_SELECTOR = "[data-coding-rail-foot]";
const INBOX_SELECTOR = "[data-coding-inbox-entry]";
const COLLAPSE_SELECTOR = "[data-coding-rail-collapse]";

/** Reset times: the 5-hour window in the clock, the week and month with their day. */
const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const DAY_CLOCK: Intl.DateTimeFormatOptions = {
	weekday: "short",
	day: "numeric",
	month: "short",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
};

/**
 * The plugin's adopted stylesheet: the slot takes no box; the ring and bar use the chat context meter's tokens; the
 * popover follows the chat figures' popover (secondary figures, a coloured bar, rows with dots and tabular numerals).
 */
const STYLE = `
[${HOST_ATTR}] { display: contents; }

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
	display: flex;
	flex-direction: column;
	gap: var(--semantic-dimension-space-gap-small);
	min-inline-size: calc(5 * var(--semantic-dimension-size-x-large));
	font: var(--semantic-typography-ui-secondary);
	letter-spacing: var(--semantic-typography-ui-secondary-letter-spacing);
	font-variant-numeric: tabular-nums;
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
	background: var(--semantic-color-background-fill-primary);
}
[data-umarahzamy-limits-popup] [data-limits-dot][data-semantic="warning"] { background: var(--semantic-color-border-warning); }
[data-umarahzamy-limits-popup] [data-limits-dot][data-semantic="negative"] { background: var(--semantic-color-border-negative); }
[data-umarahzamy-limits-popup] [data-limits-reset] { margin-block-end: var(--semantic-dimension-space-gap-small); }
[data-umarahzamy-limits-popup] [data-limits-reset]:last-child { margin-block-end: 0; }

@media (forced-colors: active) {
	[data-umarahzamy-limits-ring] [data-limits-track] { stroke: CanvasText; }
	[data-umarahzamy-limits-ring] [data-limits-fill] { stroke: Highlight; }
	[data-umarahzamy-limits-popup] [data-limits-bar-track] { fill: CanvasText; }
	[data-umarahzamy-limits-popup] [data-limits-bar-fill] { fill: Highlight; }
	[data-umarahzamy-limits-popup] [data-limits-dot] { background: Highlight; }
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

/** The usage answer, fetched on mount, when the page becomes visible again and every minute; a last good snapshot
 * stays through a failed refresh. */
function useUsage(): { readonly snapshot: LimitsSnapshot | undefined; readonly refresh: () => void } {
	const [state, setState] = useState<{ readonly snapshot: LimitsSnapshot | undefined }>({ snapshot: undefined });
	const running = useRef<AbortController | undefined>(undefined);
	const refresh = useCallback(() => {
		running.current?.abort();
		const controller = new AbortController();
		running.current = controller;
		void (async () => {
			try {
				const response = await fetch(USAGE_PATH, {
					credentials: "same-origin",
					headers: { accept: "application/json" },
					signal: controller.signal,
				});
				const answer = (await response.json()) as LimitsAnswer;
				if (controller.signal.aborted) return;
				if (answer.kind === "ok") setState({ snapshot: answer.snapshot });
			} catch {
				// A failed refresh keeps what showed; with nothing yet the ring stays hidden.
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
	return { snapshot: state.snapshot, refresh };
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

/** The reset's absolute local time: the clock for the 5-hour window, day and clock for the week and month. */
function resetTime(kind: LimitsWindowKind, resetsAt: string): string {
	return formatTime(resetsAt, kind === "session" ? CLOCK : DAY_CLOCK);
}

/** The popover's content: the source and 5-hour share, its bar, then each window's share and reset. */
function LimitsDetails({ snapshot }: { readonly snapshot: LimitsSnapshot }) {
	const { t } = useMessages(messages);
	const now = Date.now();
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
									<span aria-hidden="true" data-limits-dot="" data-semantic={semanticOf(percent)} />
									{window.label}
								</dt>
								<dd>{t("used", percent)}</dd>
							</div>
							<div data-limits-reset={window.kind}>
								<dt>{t("resetsIn")}</dt>
								<dd>{t("resetAt", until, resetTime(window.kind, window.resetsAt))}</dd>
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
	const { snapshot, refresh } = useUsage();
	const popup = usePopup();
	useEffect(() => {
		if (popup.open) refresh();
	}, [popup.open, refresh]);
	if (snapshot === undefined) return null;
	const session = snapshot.windows.find((window) => window.kind === "session") ?? snapshot.windows[0];
	if (session === undefined) return null;
	const percent = clampPercent(session.usedPercent);
	const until = countdown(Date.parse(session.resetsAt), Date.now());
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<IconButton
						aria-label={t("buttonLabel", session.label, percent, until)}
						data-umarahzamy-limits=""
						density="compact"
						title={t("tip", percent, until)}
					/>
				}
			>
				<LimitsRing percent={percent} semantic={semanticOf(percent)} />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="start" side="top" sideOffset={4}>
					<Popover.Popup data-umarahzamy-limits-popup="">
						<LimitsDetails snapshot={snapshot} />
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
