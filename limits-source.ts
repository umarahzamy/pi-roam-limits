// The OpenCode Go usage source: reads GET https://opencode.ai/zen/go/v1/usage with the server's OPENCODE_API_KEY and
// maps its rolling/weekly/monthly windows to the plugin's generic snapshot. The adapter's shape keeps another source
// a new function of the same `LimitsAnswer`, with the page unchanged.

import type { LimitsAnswer, LimitsWindow, LimitsWindowKind } from "./contract.ts";
import { clampPercent } from "./limits-format.ts";

/** The OpenCode Go source's stable id. */
export const OPENCODE_GO_SOURCE = "opencode-go";

/** The OpenCode Go source's name for people. */
export const OPENCODE_GO_SOURCE_LABEL = "OpenCode Go";

/** OpenCode Go's usage endpoint (the same one T3 Code's `go_rolling`/`go_weekly`/`go_monthly` read). */
export const OPENCODE_GO_USAGE_URL = "https://opencode.ai/zen/go/v1/usage";

/** How long one usage fetch may take. */
export const USAGE_TIMEOUT_MS = 10_000;

/** What a fetch answer needs to be read. */
export type FetchResponse = {
	readonly ok: boolean;
	readonly status: number;
	json(): Promise<unknown>;
};

/** A fetch fit for tests: the endpoint, headers and abort signal in, a response out. */
export type FetchLike = (
	url: string,
	init: { readonly headers: Record<string, string>; readonly signal: AbortSignal },
) => Promise<FetchResponse>;

/** The OpenCode Go windows in their order, with the kind and label the page shows. */
const OPENCODE_GO_WINDOWS: readonly {
	readonly key: string;
	readonly kind: LimitsWindowKind;
	readonly label: string;
}[] = [
	{ key: "rolling", kind: "session", label: "5-hour" },
	{ key: "weekly", kind: "weekly", label: "Weekly" },
	{ key: "monthly", kind: "monthly", label: "Monthly" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The OpenCode Go usage answer's windows, or `undefined` when its body isn't the shape the endpoint documents. */
export function parseOpenCodeGoUsage(payload: unknown): LimitsWindow[] | undefined {
	if (!isRecord(payload) || !isRecord(payload.usage)) return undefined;
	const usage = payload.usage;
	const windows: LimitsWindow[] = [];
	for (const { key, kind, label } of OPENCODE_GO_WINDOWS) {
		const entry = usage[key];
		if (!isRecord(entry)) return undefined;
		const { percent, resetsAt } = entry;
		if (typeof percent !== "number" || !Number.isFinite(percent)) return undefined;
		if (typeof resetsAt !== "string" || Number.isNaN(Date.parse(resetsAt))) return undefined;
		windows.push({ kind, label, usedPercent: clampPercent(percent), resetsAt });
	}
	return windows;
}

/**
 * Reads OpenCode Go's limits with `apiKey`; `signal` ends a slow fetch. The key goes only in the Authorization header
 * and never in the answer, an error reason or a log.
 */
export async function fetchOpenCodeGoUsage(
	apiKey: string,
	fetchImpl: FetchLike,
	signal: AbortSignal,
	now: () => number = Date.now,
): Promise<LimitsAnswer> {
	const key = apiKey.trim();
	if (key === "") return { kind: "unavailable", reason: "missing-key" };
	let response: FetchResponse;
	try {
		response = await fetchImpl(OPENCODE_GO_USAGE_URL, {
			headers: { accept: "application/json", authorization: `Bearer ${key}` },
			signal,
		});
	} catch {
		return { kind: "error", reason: signal.aborted ? "timeout" : "network" };
	}
	if (!response.ok) {
		const reason = `http-${response.status}`;
		// 401/403: the key isn't valid for OpenCode Go (no subscription or bad key): nothing to show, not a failure
		// the ring should keep retrying over.
		return response.status === 401 || response.status === 403
			? { kind: "unavailable", reason }
			: { kind: "error", reason };
	}
	let payload: unknown;
	try {
		payload = await response.json();
	} catch {
		// The timeout can fire while the body is still being read.
		return { kind: "error", reason: signal.aborted ? "timeout" : "malformed" };
	}
	const windows = parseOpenCodeGoUsage(payload);
	if (windows === undefined) return { kind: "error", reason: "malformed" };
	return {
		kind: "ok",
		snapshot: { source: OPENCODE_GO_SOURCE, sourceLabel: OPENCODE_GO_SOURCE_LABEL, windows, checkedAt: now() },
	};
}
