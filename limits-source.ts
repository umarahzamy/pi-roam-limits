// The OpenCode Go usage source: reads GET https://opencode.ai/zen/go/v1/usage with the server's OPENCODE_API_KEY and
// maps its rolling/weekly/monthly windows to the plugin's generic snapshot. The adapter's shape keeps another source
// a new function of the same `LimitsAnswer`, with the page unchanged.

import type { LimitsAnswer, LimitsWindow, LimitsWindowKind } from "./contract.ts";
import {
	errorInfo,
	type FetchLike,
	type FetchResponse,
	isExpiredKey,
	isRecord,
	mentionsSubscription,
	readErrorBody,
} from "./limits-fetch.ts";
import { clampPercent } from "./limits-format.ts";
import { OPENCODE_GO_SOURCE as OPENCODE_GO } from "./sources.ts";

export type { FetchLike, FetchResponse } from "./limits-fetch.ts";

/** The OpenCode Go source's stable id. */
export const OPENCODE_GO_SOURCE = OPENCODE_GO.id;

/** The OpenCode Go source's name for people. */
export const OPENCODE_GO_SOURCE_LABEL = OPENCODE_GO.label;

/** OpenCode Go's usage endpoint (the same one T3 Code's `go_rolling`/`go_weekly`/`go_monthly` read). */
export const OPENCODE_GO_USAGE_URL = "https://opencode.ai/zen/go/v1/usage";

/** How long one usage fetch may take. */
export const USAGE_TIMEOUT_MS = 10_000;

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

function unavailable(reason: string): LimitsAnswer {
	return { kind: "unavailable", source: OPENCODE_GO_SOURCE, sourceLabel: OPENCODE_GO_SOURCE_LABEL, reason };
}

function failure(reason: string): LimitsAnswer {
	return { kind: "error", source: OPENCODE_GO_SOURCE, sourceLabel: OPENCODE_GO_SOURCE_LABEL, reason };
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
 * Classifies OpenCode's non-OK status and error body:
 * - 401 with `api_key_expired` (or "expired") → an expired key (`expired-key`);
 * - any other 401 → a missing/non-existent/invalid key (`invalid-key`);
 * - 403 mentioning a subscription/plan/entitlement → a valid key without OpenCode Go (`no-subscription`);
 * - any other 403 → a key not allowed to read usage (`forbidden`);
 * - anything else → an `error` with `http-<status>`.
 */
export function classifyOpenCodeFailure(
	status: number,
	payload: unknown,
): { readonly kind: "unavailable" | "error"; readonly reason: string } {
	if (status === 401) {
		const info = errorInfo(payload);
		return { kind: "unavailable", reason: isExpiredKey(info) ? "expired-key" : "invalid-key" };
	}
	if (status === 403) {
		const info = errorInfo(payload);
		return { kind: "unavailable", reason: mentionsSubscription(info) ? "no-subscription" : "forbidden" };
	}
	return { kind: "error", reason: `http-${status}` };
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
	if (key === "") return unavailable("missing-key");
	let response: FetchResponse;
	try {
		response = await fetchImpl(OPENCODE_GO_USAGE_URL, {
			headers: { accept: "application/json", authorization: `Bearer ${key}` },
			signal,
		});
	} catch {
		return failure(signal.aborted ? "timeout" : "network");
	}
	if (!response.ok) {
		const payload = await readErrorBody(response);
		if (signal.aborted) return failure("timeout");
		const classified = classifyOpenCodeFailure(response.status, payload);
		return classified.kind === "unavailable" ? unavailable(classified.reason) : failure(classified.reason);
	}
	let payload: unknown;
	try {
		payload = await response.json();
	} catch {
		// The timeout can fire while the body is still being read.
		return failure(signal.aborted ? "timeout" : "malformed");
	}
	const windows = parseOpenCodeGoUsage(payload);
	if (windows === undefined) return failure("malformed");
	return {
		kind: "ok",
		snapshot: { source: OPENCODE_GO_SOURCE, sourceLabel: OPENCODE_GO_SOURCE_LABEL, windows, checkedAt: now() },
	};
}
