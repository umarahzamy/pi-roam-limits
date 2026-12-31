// Shared fetch and error-body helpers for the source adapters. The provider's error text is only inspected for codes
// and words to classify the failure; it is never copied into the answer or a log (it could mention account details).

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

/** Whether a parsed JSON value is an object (not an array or null). */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The pieces of a provider error body the adapter classifies (never surfaced verbatim). */
export type ErrorInfo = {
	readonly type?: string;
	readonly code?: string;
	readonly message?: string;
};

/** Reads an error body's type/code/message, tolerating the two shapes providers use (`{ error: {...} }` or flat). */
export function errorInfo(payload: unknown): ErrorInfo {
	if (!isRecord(payload)) return {};
	const outerType = typeof payload.type === "string" ? payload.type : undefined;
	const outerCode = typeof payload.code === "string" ? payload.code : undefined;
	const outerMessage = typeof payload.message === "string" ? payload.message : undefined;
	const error = payload.error;
	if (!isRecord(error)) return { type: outerType, code: outerCode, message: outerMessage };
	return {
		type: typeof error.type === "string" ? error.type : outerType,
		code: typeof error.code === "string" ? error.code : outerCode,
		message: typeof error.message === "string" ? error.message : outerMessage,
	};
}

/** Whether an error body says the API key has expired (OpenCode's `api_key_expired`, or "expired" in the message). */
export function isExpiredKey(info: ErrorInfo): boolean {
	if (info.code === "api_key_expired") return true;
	const text = `${info.type ?? ""} ${info.code ?? ""} ${info.message ?? ""}`.toLowerCase();
	return text.includes("expired");
}

/** Whether an error body mentions a subscription/plan/entitlement (whole words, so "explain" never matches "plan"). */
export function mentionsSubscription(info: ErrorInfo): boolean {
	const text = `${info.type ?? ""} ${info.code ?? ""} ${info.message ?? ""}`.toLowerCase();
	return (
		info.type === "EntitlementError" ||
		info.code === "EntitlementError" ||
		/\bsubscription\b/.test(text) ||
		/\bentitlement\b/.test(text) ||
		/\bentitled\b/.test(text) ||
		/\btoken\s+pass\b/.test(text) ||
		/\bplan\b/.test(text) ||
		/\bno\s+active\b/.test(text)
	);
}

/** Whether an error body says there is no active subscription/plan/Token Pass (negated plan wording). */
export function mentionsNoPlan(info: ErrorInfo): boolean {
	const text = `${info.type ?? ""} ${info.code ?? ""} ${info.message ?? ""}`.toLowerCase();
	if (/\bno\s+active\b/.test(text)) return true;
	if (
		/\b(no|not|without)\b/.test(text) &&
		/\b(subscription|token\s+pass|plan|entitlement|entitled|active)\b/.test(text)
	)
		return true;
	return (
		/\b(subscription|token\s+pass|plan|entitlement|entitled)\b/.test(text) &&
		/\b(missing|inactive|expired)\b/.test(text)
	);
}

/** Reads a non-OK response's JSON body, answering undefined if it has none or isn't JSON. */
export async function readErrorBody(response: FetchResponse): Promise<unknown> {
	try {
		return await response.json();
	} catch {
		return undefined;
	}
}
