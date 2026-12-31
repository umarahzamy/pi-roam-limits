// The limits plugin on the page: a page hold inserts a slot before the coding rail's Inbox entry and portals a ring
// into it. The ring always stays in the rail once the rail exists: it follows the model provider used by the open
// chat (the session's main conversation choice), or without a chat session the nearest session defaults (falling back
// to the first offered provider). With a snapshot it fills with the source's 5-hour used share (else its first
// window) in the chat context meter's colours; hovering shows an Elanor tooltip with the source, share and reset
// countdown; pressing opens a popover in the same shape as the chat figures. A missing, expired or invalid key, no
// subscription, an untracked provider or a failed fetch shows a muted ring with a "!"/"–" mark and explains the
// problem in both the hover tooltip and the popover. The page's fetch carries the tab's Bearer sign-in token: Pi
// Roam's routes have no cookies.

import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import {
	defineFacet,
	PAGE_SIGN_IN_STORAGE,
	PI_WORKSPACE,
	type SessionId,
	SIGN_IN_STORAGE,
	Translations,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { ProviderId, ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { ConversationChoice } from "@earendil-works/pi-roam/v1/sessions";
import {
	createPortal,
	Popover,
	pageHold,
	useHeld,
	useMessages,
	usePopup,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useMainConversation, useNearestDefaults, useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LimitsAnswer, LimitsSnapshot } from "./contract.ts";
import { clampPercent, countdown, type LimitsSemantic, semanticOf } from "./limits-format.ts";
import { messages } from "./messages.ts";
import { limitsPlugin } from "./plugin.ts";
import { sourceOf, VERCEL_TOKEN_PASS_SOURCE } from "./sources.ts";

/** Where the server's usage route lives. */
const USAGE_PATH = limitsPlugin.route("usage");

/** How often the page asks the server for the limits while it is visible. */
const POLL_MS = 60_000;

/** How often the countdown's "now" is recomputed (the fetch keeps its own, slower pace). */
const TICK_MS = 15_000;

/** The ring's SVG: 16 units square, the arc on radius 5.5. */
const RING_RADIUS = 5.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** What a session's main conversation model reads. */
const CHOICE_READ = ["model"] as const;

/** What Pi's workspace hold reads to turn the global sentinel (`PI_WORKSPACE === ""`) into Pi's real id. */
const PI_INFO = ["info"] as const;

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
[data-umarahzamy-limits-ring] [data-limits-mark] {
	fill: var(--semantic-color-text-secondary);
	font-family: inherit;
	font-size: 9px;
	font-weight: 700;
}

[data-umarahzamy-limits-popup] {
	min-inline-size: calc(5 * var(--semantic-dimension-size-x-large));
	font: var(--semantic-typography-ui-secondary);
	letter-spacing: var(--semantic-typography-ui-secondary-letter-spacing);
	font-variant-numeric: tabular-nums;
}
[data-umarahzamy-limits-popup] [data-limits-sources] {
	display: flex;
	flex-direction: column;
	gap: var(--semantic-dimension-space-gap-medium);
}
[data-umarahzamy-limits-popup] [data-limits-source] + [data-limits-source] {
	border-block-start: 1px solid var(--semantic-color-border-secondary);
	padding-block-start: var(--semantic-dimension-space-gap-medium);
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
[data-umarahzamy-limits-popup] [data-limits-message] {
	margin: 0;
	color: var(--semantic-color-text-secondary);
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
	[data-umarahzamy-limits-ring] [data-limits-mark] { fill: CanvasText; forced-color-adjust: none; }
	[data-umarahzamy-limits-popup] [data-limits-bar-track] { fill: CanvasText; }
	[data-umarahzamy-limits-popup] [data-limits-bar-fill][data-semantic] { fill: Highlight; forced-color-adjust: none; }
	[data-umarahzamy-limits-popup] [data-limits-dot][data-window] { background: Highlight; forced-color-adjust: none; }
	[data-umarahzamy-limits-popup] [data-limits-source] + [data-limits-source] { border-color: CanvasText; }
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

/** Whether a wire value has the shape of a `LimitsAnswer` the page can draw. */
function isLimitsAnswer(value: unknown): value is LimitsAnswer {
	if (typeof value !== "object" || value === null || !("kind" in value)) return false;
	const answer = value as Record<string, unknown>;
	if (answer.kind === "ok") {
		const snapshot = answer.snapshot;
		if (typeof snapshot !== "object" || snapshot === null) return false;
		const fields = snapshot as Record<string, unknown>;
		if (typeof fields.source !== "string" || typeof fields.sourceLabel !== "string") return false;
		if (!Array.isArray(fields.windows)) return false;
		return fields.windows.every((window) => {
			if (typeof window !== "object" || window === null) return false;
			const item = window as Record<string, unknown>;
			return (
				(item.kind === "session" || item.kind === "weekly" || item.kind === "monthly") &&
				typeof item.label === "string" &&
				typeof item.usedPercent === "number" &&
				(item.resetsAt === null || (typeof item.resetsAt === "string" && !Number.isNaN(Date.parse(item.resetsAt))))
			);
		});
	}
	if (answer.kind === "unavailable" || answer.kind === "error") {
		return (
			typeof answer.source === "string" &&
			typeof answer.sourceLabel === "string" &&
			typeof answer.reason === "string"
		);
	}
	if (answer.kind === "untracked") return typeof answer.provider === "string";
	return false;
}

function clientError(sourceLabel: string, reason: string): LimitsAnswer {
	return { kind: "error", source: "", sourceLabel, reason };
}

/** Fetches one provider's usage answer from Pi's route, turning transport/HTTP/body failures into client errors. */
async function requestUsage(provider: string, token: string, signal: AbortSignal): Promise<LimitsAnswer> {
	try {
		const query = new URLSearchParams({ provider });
		const response = await fetch(`${USAGE_PATH}?${query}`, {
			headers: { accept: "application/json", authorization: `Bearer ${token}` },
			signal,
		});
		if (signal.aborted) return clientError(provider, "network");
		if (!response.ok) {
			const reason =
				response.status === 401 || response.status === 403 ? "unauthorized" : `page-http-${response.status}`;
			return clientError(provider, reason);
		}
		let answer: unknown;
		try {
			answer = await response.json();
		} catch {
			return clientError(provider, signal.aborted ? "network" : "malformed");
		}
		if (signal.aborted) return clientError(provider, "network");
		return isLimitsAnswer(answer) ? answer : clientError(provider, "malformed");
	} catch {
		return clientError(provider, "network");
	}
}

/** The active provider's usage answer, fetched on mount, when the page becomes visible again and every minute; a last
 * good snapshot stays through a failed refresh, while an unavailable answer replaces it. `settled` turns true once
 * the first attempt has an outcome, so the empty track ring shows only while that first request is in flight. */
function useUsage(
	provider: string | undefined,
	providerLabel: string | undefined,
): {
	readonly answer: LimitsAnswer | undefined;
	readonly settled: boolean;
	readonly refresh: () => void;
} {
	const [state, setState] = useState<{
		readonly provider: string | undefined;
		readonly answer: LimitsAnswer | undefined;
		readonly settled: boolean;
	}>({ provider: undefined, answer: undefined, settled: false });
	const running = useRef<AbortController | undefined>(undefined);
	const labelRef = useRef(providerLabel);
	labelRef.current = providerLabel;
	const refresh = useCallback(() => {
		running.current?.abort();
		const token = pageToken();
		const sourceLabel = labelRef.current ?? "Limits";
		if (provider === undefined) {
			setState((last) =>
				last.provider === undefined && last.answer === undefined && last.settled
					? last
					: { provider: undefined, answer: undefined, settled: true },
			);
			return;
		}
		if (token === null) {
			const next = clientError(sourceLabel, "unauthorized");
			setState((last) =>
				last.provider === provider &&
				last.settled &&
				last.answer?.kind === "error" &&
				last.answer.reason === "unauthorized"
					? last
					: { provider, answer: next, settled: true },
			);
			return;
		}
		const controller = new AbortController();
		running.current = controller;
		setState((last) => (last.provider === provider ? last : { provider, answer: undefined, settled: false }));
		void requestUsage(provider, token, controller.signal).then((next) => {
			if (controller.signal.aborted) return;
			setState((last) => {
				if (last.provider !== provider) return last;
				const answer = next.kind === "error" && last.answer?.kind === "ok" ? last.answer : next;
				return { provider, answer, settled: true };
			});
		});
	}, [provider]);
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
	if (provider === undefined) return { answer: undefined, settled: true, refresh };
	if (state.provider !== provider) return { answer: undefined, settled: false, refresh };
	return { answer: state.answer, settled: state.settled, refresh };
}

/** One provider row as the model picker lists it, for the popover's all-listed list. */
type ListedProvider = { readonly provider: string; readonly label: string };

/** Fetches every non-active listed provider's usage while the popover is open; answers stay keyed by provider id. */
function useListedUsage(
	entries: readonly ListedProvider[],
	activeProvider: string | undefined,
): ReadonlyMap<string, LimitsAnswer> {
	const [answers, setAnswers] = useState<ReadonlyMap<string, LimitsAnswer>>(() => new Map());
	useEffect(() => {
		const others = entries.filter((entry) => entry.provider !== activeProvider);
		if (others.length === 0) return;
		const controllers: AbortController[] = [];
		const fetchAll = () => {
			for (const controller of controllers) controller.abort();
			controllers.length = 0;
			const token = pageToken();
			for (const entry of others) {
				if (token === null) {
					setAnswers((prev) => new Map(prev).set(entry.provider, clientError(entry.label, "unauthorized")));
					continue;
				}
				const controller = new AbortController();
				controllers.push(controller);
				void requestUsage(entry.provider, token, controller.signal).then((next) => {
					if (controller.signal.aborted) return;
					setAnswers((prev) => {
						const last = prev.get(entry.provider);
						const answer = next.kind === "error" && last?.kind === "ok" ? last : next;
						return new Map(prev).set(entry.provider, answer);
					});
				});
			}
		};
		fetchAll();
		const timer = window.setInterval(() => {
			if (!document.hidden) fetchAll();
		}, POLL_MS);
		const visible = () => {
			if (!document.hidden) fetchAll();
		};
		document.addEventListener("visibilitychange", visible);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", visible);
			for (const controller of controllers) controller.abort();
		};
	}, [entries, activeProvider]);
	return answers;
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

/** A settled ring without a snapshot: the empty track plus a mark (`!` for a problem, `–` for no tracked source). */
function LimitsMutedRing({ mark }: { readonly mark: "!" | "–" }) {
	return (
		<svg aria-hidden="true" data-limits-muted="" data-umarahzamy-limits-ring="" viewBox="0 0 16 16">
			<circle cx="8" cy="8" data-limits-track="" fill="none" r={RING_RADIUS} strokeWidth="2" />
			<text data-limits-mark="" textAnchor="middle" x="8" y="11.5">
				{mark}
			</text>
		</svg>
	);
}

/** Holds the slot with an empty track while the provider selection or the first usage answer is loading. */
function LimitsPlaceholder() {
	return (
		<span aria-hidden="true" data-umarahzamy-limits-placeholder="">
			<LimitsRing percent={0} semantic="neutral" />
		</span>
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
					const until = window.resetsAt === null ? null : countdown(Date.parse(window.resetsAt), now);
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
								<dd>
									{window.resetsAt === null || until === null
										? t("startsOnFirstRequest")
										: t("resetAt", until, window.resetsAt, window.kind !== "session")}
								</dd>
							</div>
						</Fragment>
					);
				})}
			</dl>
		</section>
	);
}

/** The model provider chosen for the rail: loading, or a provider id (undefined when none is chosen), its name and
 * every provider listed at the workspace for the popover's all-listed view. */
type ProviderSelection =
	| { readonly kind: "loading" }
	| {
			readonly kind: "ready";
			readonly provider: string | undefined;
			readonly providerLabel: string | undefined;
			readonly listed: readonly ListedProvider[];
	  };

const LOADING_SELECTION: ProviderSelection = { kind: "loading" };

function providerLabelOf(rows: readonly ProviderRows[] | undefined, provider: string | undefined): string | undefined {
	if (rows === undefined || provider === undefined) return undefined;
	const row = rows.find((one) => one.provider === provider);
	const name = row?.name.trim() || row?.providerName.trim();
	return name === "" ? undefined : name;
}

/** The first provider from the end with a model, as a start composer picks when no default is set. */
function firstOfferedProvider(rows: readonly ProviderRows[] | undefined): ProviderId | undefined {
	if (rows === undefined) return undefined;
	for (let index = rows.length - 1; index >= 0; index -= 1) {
		const row = rows[index];
		if (row !== undefined && row.models.length > 0) return row.provider;
	}
	return undefined;
}

/** Every listed provider row, keeping the active provider in the list even when the rows are not ready yet. */
function listedFromRows(
	rows: readonly ProviderRows[] | undefined,
	activeProvider: string | undefined,
	activeLabel: string | undefined,
): ListedProvider[] {
	const listed: ListedProvider[] = [];
	const seen = new Set<string>();
	const add = (provider: string, label: string | undefined) => {
		if (provider === "" || seen.has(provider)) return;
		seen.add(provider);
		const name = label?.trim() ?? "";
		listed.push({ provider, label: name === "" ? provider : name });
	};
	for (const row of rows ?? []) {
		const provider = String(row.provider);
		const label = row.name.trim() || row.providerName.trim() || provider;
		add(provider, label);
	}
	if (activeProvider !== undefined) add(activeProvider, activeLabel);
	return listed;
}

/** The popover's all-listed view: one section per listed provider, active provider first, each drawn as its limits
 * details or its handled problem (no key, expired/invalid key, no subscription, forbidden, untracked, loading). */
function AllLimitsSources({
	listed,
	activeProvider,
	activeLabel,
	activeAnswer,
	now,
	describeProblem,
}: {
	readonly listed: readonly ListedProvider[];
	readonly activeProvider: string | undefined;
	readonly activeLabel: string | undefined;
	readonly activeAnswer: LimitsAnswer | undefined;
	readonly now: number;
	readonly describeProblem: (sourceId: string | undefined, sourceLabel: string, reason: string) => string;
}) {
	const { t } = useMessages(messages);
	const entries = useMemo(() => {
		const ordered: ListedProvider[] = [];
		const seen = new Set<string>();
		if (activeProvider !== undefined) {
			const active = listed.find((entry) => entry.provider === activeProvider);
			ordered.push({
				provider: activeProvider,
				label: activeLabel?.trim() || active?.label || "Limits",
			});
			seen.add(activeProvider);
		}
		for (const entry of listed) {
			if (seen.has(entry.provider)) continue;
			seen.add(entry.provider);
			ordered.push(entry);
		}
		return ordered;
	}, [listed, activeProvider, activeLabel]);
	const answers = useListedUsage(entries, activeProvider);

	const sections = entries.map((entry) => {
		const answer = entry.provider === activeProvider ? activeAnswer : answers.get(entry.provider);
		if (answer === undefined) {
			return (
				<section data-limits-details="" data-limits-source={entry.provider} key={entry.provider}>
					<header data-limits-head="">
						<Popover.Title>{entry.label}</Popover.Title>
					</header>
					<p data-limits-message="">{t("loading")}</p>
				</section>
			);
		}
		if (answer.kind === "untracked") {
			return (
				<section data-limits-details="" data-limits-source={entry.provider} key={entry.provider}>
					<header data-limits-head="">
						<Popover.Title>{entry.label}</Popover.Title>
					</header>
					<p data-limits-message="">{t("untracked")}</p>
				</section>
			);
		}
		if (answer.kind === "ok") {
			return (
				<div data-limits-source={entry.provider} key={entry.provider}>
					<LimitsDetails now={now} snapshot={answer.snapshot} />
				</div>
			);
		}
		const sourceLabel = answer.source === "" ? entry.label : answer.sourceLabel;
		const message = describeProblem(answer.source, sourceLabel, answer.reason);
		return (
			<section data-limits-details="" data-limits-source={entry.provider} key={entry.provider}>
				<header data-limits-head="">
					<Popover.Title>{sourceLabel}</Popover.Title>
				</header>
				<p data-limits-message="">{message}</p>
			</section>
		);
	});
	if (sections.length === 0) {
		const title = activeLabel ?? "Limits";
		const message = activeProvider === undefined ? t("noProvider") : t("untracked");
		sections.push(
			<section data-limits-details="" data-limits-source="" key="none">
				<header data-limits-head="">
					<Popover.Title>{title}</Popover.Title>
				</header>
				<p data-limits-message="">{message}</p>
			</section>,
		);
	}
	return <div data-limits-sources="">{sections}</div>;
}

/** The rail's ring button and hover stay on the active provider; its popover lists every listed provider. */
function LimitsRail({ selection }: { readonly selection: ProviderSelection }) {
	const { t } = useMessages(messages);
	const provider = selection.kind === "ready" ? selection.provider : undefined;
	const providerLabel = selection.kind === "ready" ? selection.providerLabel : undefined;
	const listed = selection.kind === "ready" ? selection.listed : [];
	const { answer, settled, refresh } = useUsage(provider, providerLabel);
	const popup = usePopup();
	const wasOpen = useRef(false);
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
		return () => window.clearInterval(timer);
	}, []);
	useEffect(() => {
		if (popup.open && !wasOpen.current) refresh();
		wasOpen.current = popup.open;
	}, [popup.open, refresh]);

	const describeProblem = (sourceId: string | undefined, sourceLabel: string, reason: string): string => {
		const source = sourceId === undefined || sourceId === "" ? undefined : sourceOf(sourceId);
		switch (reason) {
			case "missing-key":
				return t("missingKey");
			case "expired-key":
				return t("expiredKey", source?.keyConsole ?? sourceLabel);
			case "invalid-key":
				return t("invalidKey");
			case "sign-in-again":
				return t("signInAgain");
			case "key-failed":
				return t("keyFailed");
			case "configured-provider":
				return t("configuredProvider");
			case "provider-auth":
				return t("providerAuth");
			case "no-subscription":
				return t("noSubscription", source?.planLabel ?? sourceLabel);
			case "forbidden":
				return source?.id === VERCEL_TOKEN_PASS_SOURCE.id ? t("forbiddenVercel") : t("forbidden");
			case "balance-unavailable":
				return t("balanceUnavailable");
			case "no-token-pass":
				return t("noTokenPass");
			case "timeout":
				return t("timeout");
			case "network":
				return t("networkError");
			case "unauthorized":
				return t("unauthorized");
			case "malformed":
				return t("malformed");
			default: {
				const status = reason.startsWith("http-")
					? Number(reason.slice(5))
					: reason.startsWith("page-http-")
						? Number(reason.slice(10))
						: Number.NaN;
				return Number.isFinite(status) ? t("httpError", status) : t("malformed");
			}
		}
	};

	if (selection.kind === "loading") return <LimitsPlaceholder />;
	if (provider !== undefined && (!settled || answer === undefined)) return <LimitsPlaceholder />;

	const active = (():
		| {
				readonly buttonLabel: string;
				readonly tip: string;
				readonly state: string;
				readonly ring: ReactNode;
		  }
		| undefined => {
		if (provider === undefined) {
			const message = t("noProvider");
			return {
				buttonLabel: t("problem", "Limits", message),
				tip: t("problem", "Limits", message),
				state: "untracked",
				ring: <LimitsMutedRing mark="–" />,
			};
		}
		if (answer === undefined) return undefined;
		if (answer.kind === "untracked") {
			const sourceLabel = providerLabel ?? "Limits";
			const message = t("untracked");
			return {
				buttonLabel: t("problem", sourceLabel, message),
				tip: t("problem", sourceLabel, message),
				state: "untracked",
				ring: <LimitsMutedRing mark="–" />,
			};
		}
		if (answer.kind !== "ok") {
			const sourceLabel = answer.source === "" ? (providerLabel ?? "Limits") : answer.sourceLabel;
			const message = describeProblem(answer.source, sourceLabel, answer.reason);
			return {
				buttonLabel: t("problem", sourceLabel, message),
				tip: t("problem", sourceLabel, message),
				state: answer.kind,
				ring: <LimitsMutedRing mark="!" />,
			};
		}
		const snapshot = answer.snapshot;
		const session = snapshot.windows.find((window) => window.kind === "session") ?? snapshot.windows[0];
		if (session === undefined) {
			const sourceLabel = snapshot.sourceLabel === "" ? (providerLabel ?? "Limits") : snapshot.sourceLabel;
			const message = t("malformed");
			return {
				buttonLabel: t("problem", sourceLabel, message),
				tip: t("problem", sourceLabel, message),
				state: "error",
				ring: <LimitsMutedRing mark="!" />,
			};
		}
		const percent = clampPercent(session.usedPercent);
		return {
			buttonLabel:
				session.resetsAt === null
					? t("buttonLabelUnstarted", snapshot.sourceLabel, session.label, percent)
					: t(
							"buttonLabel",
							snapshot.sourceLabel,
							session.label,
							percent,
							countdown(Date.parse(session.resetsAt), now),
						),
			tip:
				session.resetsAt === null
					? t("tipUnstarted", snapshot.sourceLabel, session.label, percent)
					: t("tip", snapshot.sourceLabel, session.label, percent, countdown(Date.parse(session.resetsAt), now)),
			state: "ok",
			ring: <LimitsRing percent={percent} semantic={semanticOf(percent)} />,
		};
	})();
	if (active === undefined) return <LimitsPlaceholder />;

	return (
		<Popover.Root popup={popup}>
			<Tooltip.Root>
				<Popover.Trigger
					render={
						<Tooltip.Trigger
							render={
								<IconButton
									aria-label={active.buttonLabel}
									data-limits-state={active.state}
									data-umarahzamy-limits=""
									density="compact"
								/>
							}
						>
							{active.ring}
						</Tooltip.Trigger>
					}
				/>
				<Tooltip.Portal>
					<Tooltip.Positioner side="top" sideOffset={4}>
						<Tooltip.Popup data-umarahzamy-limits-tip="">{active.tip}</Tooltip.Popup>
					</Tooltip.Positioner>
				</Tooltip.Portal>
			</Tooltip.Root>
			<Popover.Portal>
				<Popover.Positioner align="start" side="top" sideOffset={4}>
					<Popover.Popup data-umarahzamy-limits-popup="">
						{popup.open ? (
							<AllLimitsSources
								activeAnswer={answer}
								activeLabel={providerLabel}
								activeProvider={provider}
								describeProblem={describeProblem}
								listed={listed}
								now={now}
							/>
						) : null}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** The open chat's provider: the main conversation's model choice, else the session's nearest default/offered. */
function SessionProvider({ session }: { readonly session: SessionId }) {
	const main = useMainConversation(session);
	const conversation = main.kind === "ready" ? main.main : undefined;
	const choice = useHeld(
		ConversationChoice,
		conversation === undefined ? undefined : { session, conversation },
		CHOICE_READ,
	);
	const defaults = useNearestDefaults(session);
	const offered = useSessionModels(session, "own");
	if (main.kind === "loading" || (conversation !== undefined && choice.kind === "loading")) {
		return <LimitsRail selection={LOADING_SELECTION} />;
	}
	const rows = offered.kind === "ready" ? offered.rows : undefined;
	const chosen = choice.kind === "ready" ? choice.held.data.model?.provider : undefined;
	const fallback =
		(defaults.kind === "ready" ? defaults.defaults?.model?.provider : undefined) ?? firstOfferedProvider(rows);
	const provider = chosen ?? fallback;
	const providerLabel = providerLabelOf(rows, provider);
	if (
		(provider === undefined && (defaults.kind === "loading" || offered.kind === "loading")) ||
		(provider !== undefined && providerLabel === undefined && offered.kind === "loading")
	) {
		return <LimitsRail selection={LOADING_SELECTION} />;
	}
	return (
		<LimitsRail
			selection={{
				kind: "ready",
				provider,
				providerLabel,
				listed: listedFromRows(rows, provider ?? undefined, providerLabel),
			}}
		/>
	);
}

/** Without an open chat session: the nearest session defaults, else the first provider offered there. */
function DefaultProvider({ workspace }: { readonly workspace: WorkspaceId }) {
	const defaults = useNearestDefaults(workspace);
	const offered = useSessionModels(workspace, "new");
	if (defaults.kind === "loading" || offered.kind === "loading") {
		return <LimitsRail selection={LOADING_SELECTION} />;
	}
	const rows = offered.kind === "ready" ? offered.rows : undefined;
	const provider =
		(defaults.kind === "ready" ? defaults.defaults?.model?.provider : undefined) ?? firstOfferedProvider(rows);
	const providerLabel = providerLabelOf(rows, provider);
	return (
		<LimitsRail
			selection={{
				kind: "ready",
				provider,
				providerLabel,
				listed: listedFromRows(rows, provider, providerLabel),
			}}
		/>
	);
}

/** Picks the provider source: a session's open chat provider, else the nearest default provider at the workspace. */
function ProviderGate({ workspace }: { readonly workspace: WorkspaceId }) {
	const agent = useSessionAgent(workspace as SessionId, []);
	if (agent.kind === "loading") return <LimitsRail selection={LOADING_SELECTION} />;
	if (agent.kind === "ready") return <SessionProvider session={workspace as SessionId} />;
	return <DefaultProvider workspace={workspace} />;
}

/** The rail's limits control, following the address's workspace and the open session when there is one. */
function LimitsButton() {
	const route = useRoute();
	// Pi's workspace id: `PI_WORKSPACE` is the "" sentinel; the page's one workspace hold turns it into the real id.
	const pi = useWorkspace(PI_WORKSPACE, PI_INFO);
	const routed = route.kind === "target" || route.kind === "at" ? route.target.workspace : undefined;
	const piId = pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const workspace = routed ?? piId;
	if (workspace === undefined) return <LimitsPlaceholder />;
	return <ProviderGate key={workspace} workspace={workspace} />;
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
