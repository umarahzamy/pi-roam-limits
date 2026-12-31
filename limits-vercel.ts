// The Vercel Token Pass usage source: reads GET https://ai-gateway.vercel.sh/v1/credits with the server's
// AI_GATEWAY_API_KEY and maps its Token Pass balance and 5-hour window to the plugin's generic snapshot. Token Pass
// has no weekly window: its monthly share comes from granted/remaining (or granted = window limit × 5 when the
// endpoint omits granted) and its 5-hour share comes from the active token_pass.window. Balance and total_used are
// ignored: the plugin shows limits only.

import type { LimitsAnswer, LimitsWindow } from "./contract.ts";
import {
	errorInfo,
	type FetchLike,
	type FetchResponse,
	isExpiredKey,
	isRecord,
	mentionsNoPlan,
	readErrorBody,
} from "./limits-fetch.ts";
import { clampPercent } from "./limits-format.ts";
import { VERCEL_TOKEN_PASS_SOURCE as VERCEL_SOURCE } from "./sources.ts";

export type { FetchLike, FetchResponse } from "./limits-fetch.ts";

/** The Vercel Token Pass source's stable id. */
export const VERCEL_TOKEN_PASS_SOURCE = VERCEL_SOURCE.id;

/** The Vercel Token Pass source's name for people. */
export const VERCEL_TOKEN_PASS_SOURCE_LABEL = VERCEL_SOURCE.label;

/** Vercel AI Gateway's credits endpoint, which carries the Token Pass balance. */
export const VERCEL_TOKEN_PASS_USAGE_URL = "https://ai-gateway.vercel.sh/v1/credits";

/** What parsing Vercel's credits body says: windows, no Token Pass, a temporary null balance, or a malformed body. */
export type VercelTokenPassParse =
	| { readonly kind: "ok"; readonly windows: readonly LimitsWindow[] }
	| { readonly kind: "no-subscription" }
	| { readonly kind: "balance-unavailable" }
	| { readonly kind: "malformed" };

/** Reads an amount the endpoint may send as a JSON number or a decimal string ("12.50"); negative is malformed. */
function parseAmount(value: unknown): number | undefined {
	if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : undefined;
	if (typeof value !== "string") return undefined;
	const text = value.trim();
	if (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return undefined;
	const parsed = Number(text);
	return Number.isFinite(parsed) ? parsed : undefined;
}

/** Reads an ISO instant: null/undefined/"" → null (no window/reset yet); an invalid date string is malformed. */
function parseIso(value: unknown): string | null | undefined {
	if (value === null || value === undefined || value === "") return null;
	if (typeof value !== "string") return undefined;
	const text = value.trim();
	if (text === "") return null;
	return Number.isNaN(Date.parse(text)) ? undefined : text;
}

/**
 * Maps Vercel AI Gateway's credits body (the Token Pass fixture shape) to the plugin's windows:
 * - `token_pass: null` (or absent) → no active Vercel Token Pass (`no-subscription`);
 * - `remaining: null` → the balance could not be read (temporary: `balance-unavailable`);
 * - `window: null` → no 5-hour window (Plus plan: monthly only);
 * - monthly share = (granted − remaining) / granted (granted defaults to window.limit × 5);
 * - any missing, non-numeric or negative field rejects the body as `malformed`.
 */
export function parseVercelTokenPassCredits(payload: unknown): VercelTokenPassParse {
	if (!isRecord(payload)) return { kind: "malformed" };
	const tokenPass = payload.token_pass;
	if (tokenPass === null || tokenPass === undefined) return { kind: "no-subscription" };
	if (!isRecord(tokenPass)) return { kind: "malformed" };

	const rawGranted = tokenPass.granted;
	let granted: number | undefined;
	if (rawGranted !== null && rawGranted !== undefined) {
		const parsed = parseAmount(rawGranted);
		if (parsed === undefined) return { kind: "malformed" };
		if (parsed === 0) return { kind: "no-subscription" };
		granted = parsed;
	}

	if (tokenPass.remaining === null) return { kind: "balance-unavailable" };
	const remaining = parseAmount(tokenPass.remaining);
	if (remaining === undefined) return { kind: "malformed" };

	const resetsAt = parseIso(tokenPass.resets_at);
	if (resetsAt === undefined) return { kind: "malformed" };

	let window: LimitsWindow | undefined;
	let windowGrant: number | undefined;
	const rawWindow = tokenPass.window;
	if (rawWindow !== null && rawWindow !== undefined) {
		if (!isRecord(rawWindow)) return { kind: "malformed" };
		const limit = parseAmount(rawWindow.limit);
		const used = parseAmount(rawWindow.used);
		if (limit === undefined || used === undefined || limit <= 0) return { kind: "malformed" };
		const windowResetsAt = parseIso(rawWindow.resets_at);
		if (windowResetsAt === undefined) return { kind: "malformed" };
		window = {
			kind: "session",
			label: "5-hour",
			usedPercent: clampPercent((used / limit) * 100),
			resetsAt: windowResetsAt,
		};
		windowGrant = limit * 5;
	}

	if (granted === undefined) granted = windowGrant;
	if (granted === undefined) return { kind: "malformed" };

	const monthly: LimitsWindow = {
		kind: "monthly",
		label: "Monthly",
		usedPercent: clampPercent(((granted - remaining) / granted) * 100),
		resetsAt,
	};
	return { kind: "ok", windows: window === undefined ? [monthly] : [window, monthly] };
}

/**
 * Classifies Vercel AI Gateway's non-OK status and error body:
 * - 401 with "expired" → `expired-key`; any other 401 → `invalid-key`;
 * - 403 mentioning no active subscription/Token Pass → `no-subscription`; other 403 (including a Token Pass-scoped
 *   key that can't read /v1/credits) → `forbidden`;
 * - other statuses → `error` `http-<status>`; HTTP 402 is parsed as a possible Token Pass payload by the fetch.
 */
export function classifyVercelFailure(
	status: number,
	payload: unknown,
): { readonly kind: "unavailable" | "error"; readonly reason: string } {
	const info = errorInfo(payload);
	if (status === 401) {
		return { kind: "unavailable", reason: isExpiredKey(info) ? "expired-key" : "invalid-key" };
	}
	if (status === 403) {
		return { kind: "unavailable", reason: mentionsNoPlan(info) ? "no-subscription" : "forbidden" };
	}
	return { kind: "error", reason: `http-${status}` };
}

function unavailable(reason: string): LimitsAnswer {
	return {
		kind: "unavailable",
		source: VERCEL_TOKEN_PASS_SOURCE,
		sourceLabel: VERCEL_TOKEN_PASS_SOURCE_LABEL,
		reason,
	};
}

function failure(reason: string): LimitsAnswer {
	return { kind: "error", source: VERCEL_TOKEN_PASS_SOURCE, sourceLabel: VERCEL_TOKEN_PASS_SOURCE_LABEL, reason };
}

/**
 * Reads Vercel Token Pass limits with `apiKey`; `signal` ends a slow fetch. The key goes only in the Authorization
 * header and never in the answer, an error reason or a log.
 */
export async function fetchVercelTokenPassCredits(
	apiKey: string,
	fetchImpl: FetchLike,
	signal: AbortSignal,
	now: () => number = Date.now,
): Promise<LimitsAnswer> {
	const key = apiKey.trim();
	if (key === "") return unavailable("missing-key");
	let response: FetchResponse;
	try {
		response = await fetchImpl(VERCEL_TOKEN_PASS_USAGE_URL, {
			headers: { accept: "application/json", authorization: `Bearer ${key}` },
			signal,
		});
	} catch {
		return failure(signal.aborted ? "timeout" : "network");
	}
	// 402 can still carry a valid Token Pass (a team with zero AI Gateway credit); parse it like 200.
	if (!response.ok && response.status !== 402) {
		const payload = await readErrorBody(response);
		if (signal.aborted) return failure("timeout");
		const classified = classifyVercelFailure(response.status, payload);
		return classified.kind === "unavailable" ? unavailable(classified.reason) : failure(classified.reason);
	}
	let payload: unknown;
	try {
		payload = await response.json();
	} catch {
		if (signal.aborted) return failure("timeout");
		return response.status === 402 ? unavailable("no-token-pass") : failure("malformed");
	}
	const parsed = parseVercelTokenPassCredits(payload);
	if (response.status === 402 && parsed.kind !== "ok") return unavailable("no-token-pass");
	switch (parsed.kind) {
		case "ok":
			return {
				kind: "ok",
				snapshot: {
					source: VERCEL_TOKEN_PASS_SOURCE,
					sourceLabel: VERCEL_TOKEN_PASS_SOURCE_LABEL,
					windows: parsed.windows,
					checkedAt: now(),
				},
			};
		case "no-subscription":
			return unavailable("no-subscription");
		case "balance-unavailable":
			return failure("balance-unavailable");
		case "malformed":
			return failure("malformed");
	}
}
