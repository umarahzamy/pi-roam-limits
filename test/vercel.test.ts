import assert from "node:assert/strict";
import test from "node:test";
import {
	classifyVercelFailure,
	type FetchLike,
	fetchVercelTokenPassCredits,
	parseVercelTokenPassCredits,
	VERCEL_TOKEN_PASS_SOURCE,
	VERCEL_TOKEN_PASS_SOURCE_LABEL,
	VERCEL_TOKEN_PASS_USAGE_URL,
} from "../limits-vercel.ts";
import { providerTypeFromKind, sourceForProviderType } from "../sources.ts";

const SOURCE = { source: "vercel-token-pass", sourceLabel: "Vercel Token Pass" };
const unavailable = (reason: string) => ({ kind: "unavailable", ...SOURCE, reason });
const failure = (reason: string) => ({ kind: "error", ...SOURCE, reason });
const signal = new AbortController().signal;

function assertPercent(actual: number | undefined, expected: number) {
	assert.notEqual(actual, undefined);
	assert.ok(Math.abs((actual ?? Number.NaN) - expected) < 1e-9, `${actual} != ${expected}`);
}

/** An active Token Pass with a 5-hour window, numeric-string amounts, plus ignored balance fields. */
const ACTIVE = {
	balance: "12.50",
	total_used: "7.50",
	token_pass: {
		granted: "20",
		remaining: "7.5",
		resets_at: "2027-01-15T00:00:00.000Z",
		window: {
			limit: "5",
			used: "1.25",
			started_at: "2026-12-31T10:00:00.000Z",
			resets_at: "2026-12-31T15:00:00.000Z",
		},
	},
};

test("maps an active Token Pass to its 5-hour and monthly windows, ignoring balance and totals", () => {
	const parsed = parseVercelTokenPassCredits(ACTIVE);
	assert.equal(parsed.kind, "ok");
	if (parsed.kind !== "ok") return;
	assert.equal(parsed.windows.length, 2);
	assert.equal(parsed.windows[0]?.kind, "session");
	assert.equal(parsed.windows[0]?.label, "5-hour");
	assertPercent(parsed.windows[0]?.usedPercent, 25);
	assert.equal(parsed.windows[0]?.resetsAt, "2026-12-31T15:00:00.000Z");
	assert.equal(parsed.windows[1]?.kind, "monthly");
	assert.equal(parsed.windows[1]?.label, "Monthly");
	assertPercent(parsed.windows[1]?.usedPercent, 62.5);
	assert.equal(parsed.windows[1]?.resetsAt, "2027-01-15T00:00:00.000Z");
	const text = JSON.stringify(parsed);
	assert.equal(text.includes("balance"), false);
	assert.equal(text.includes("total_used"), false);
});

test("keeps an idle 5-hour window without a reset instant and no weekly window", () => {
	const parsed = parseVercelTokenPassCredits({
		token_pass: {
			granted: 10,
			remaining: "10",
			resets_at: "2027-02-01T00:00:00.000Z",
			window: { limit: 5, used: "0", started_at: null, resets_at: null },
		},
	});
	assert.equal(parsed.kind, "ok");
	if (parsed.kind !== "ok") return;
	assert.deepEqual(parsed.windows, [
		{ kind: "session", label: "5-hour", usedPercent: 0, resetsAt: null },
		{ kind: "monthly", label: "Monthly", usedPercent: 0, resetsAt: "2027-02-01T00:00:00.000Z" },
	]);
});

test("maps a plus plan with no 5-hour window to the monthly window only", () => {
	const parsed = parseVercelTokenPassCredits({
		token_pass: { granted: "50", remaining: "40", resets_at: "2027-02-01T00:00:00.000Z", window: null },
	});
	assert.equal(parsed.kind, "ok");
	if (parsed.kind !== "ok") return;
	assert.equal(parsed.windows.length, 1);
	assert.equal(parsed.windows[0]?.kind, "monthly");
	assertPercent(parsed.windows[0]?.usedPercent, 20);
});

test("falls back to window.limit × 5 when granted is omitted, clamps shares and reads empty dates as null", () => {
	const parsed = parseVercelTokenPassCredits({
		token_pass: {
			remaining: "15",
			resets_at: "",
			window: { limit: 5, used: 6, resets_at: "" },
		},
	});
	assert.equal(parsed.kind, "ok");
	if (parsed.kind !== "ok") return;
	assertPercent(parsed.windows[0]?.usedPercent, 100);
	assert.equal(parsed.windows[0]?.resetsAt, null);
	assertPercent(parsed.windows[1]?.usedPercent, 40);
	assert.equal(parsed.windows[1]?.resetsAt, null);
	const sample = parseVercelTokenPassCredits({
		balance: "95.50",
		token_pass: {
			remaining: "12.34",
			resets_at: "2026-12-01T00:00:00.000Z",
			window: {
				limit: "4.00",
				used: "1.25",
				started_at: "2026-11-15T12:00:00.000Z",
				resets_at: "2026-11-15T17:00:00.000Z",
			},
		},
		total_used: "4.50",
	});
	assert.equal(sample.kind, "ok");
	if (sample.kind !== "ok") return;
	assertPercent(sample.windows[0]?.usedPercent, 31.25);
	assertPercent(sample.windows[1]?.usedPercent, 38.3);
});

test("clamps a remaining balance larger than granted to 0% used", () => {
	const parsed = parseVercelTokenPassCredits({
		token_pass: { granted: 10, remaining: 12, resets_at: "2027-01-01T00:00:00.000Z", window: null },
	});
	assert.equal(parsed.kind, "ok");
	if (parsed.kind !== "ok") return;
	assertPercent(parsed.windows[0]?.usedPercent, 0);
});

test("reports no Token Pass, a null balance and malformed credit bodies", () => {
	assert.deepEqual(parseVercelTokenPassCredits({ token_pass: null }), { kind: "no-subscription" });
	assert.deepEqual(parseVercelTokenPassCredits({}), { kind: "no-subscription" });
	assert.deepEqual(parseVercelTokenPassCredits({ token_pass: { granted: 0, remaining: 0 } }), {
		kind: "no-subscription",
	});
	assert.deepEqual(
		parseVercelTokenPassCredits({
			token_pass: { granted: 10, remaining: null, resets_at: null, window: null },
		}),
		{ kind: "balance-unavailable" },
	);
	for (const malformed of [
		undefined,
		[],
		{ token_pass: "none" },
		{ token_pass: { granted: "ten", remaining: "5" } },
		{ token_pass: { granted: 10, remaining: "abc" } },
		{ token_pass: { granted: 10, remaining: -1 } },
		{ token_pass: { granted: -1, remaining: 0 } },
		{ token_pass: { granted: 10, remaining: 5, window: { limit: 0, used: 0 } } },
		{ token_pass: { granted: 10, remaining: 5, window: { limit: 5, used: -1 } } },
		{ token_pass: { granted: 10, remaining: 5, window: { limit: "x", used: 0 } } },
		{ token_pass: { remaining: 5, window: null } },
		{ token_pass: { granted: 10, remaining: 5, resets_at: 123, window: null } },
		{ token_pass: { remaining: "1", resets_at: "not-a-date" } },
		{ token_pass: { remaining: "1", window: { limit: "1" } } },
		{ token_pass: { remaining: "1", window: { limit: "1", used: "0", resets_at: "not-a-date" } } },
		{ token_pass: { remaining: "0x10" } },
	]) {
		assert.deepEqual(parseVercelTokenPassCredits(malformed), { kind: "malformed" });
	}
});

test("classifies Vercel's 401 and 403 bodies: expired, invalid, forbidden, no subscription", () => {
	assert.deepEqual(
		classifyVercelFailure(401, { error: { code: "api_key_expired", message: "This API key has expired." } }),
		{ kind: "unavailable", reason: "expired-key" },
	);
	assert.deepEqual(classifyVercelFailure(401, { error: { message: "Invalid API key" } }), {
		kind: "unavailable",
		reason: "invalid-key",
	});
	assert.deepEqual(classifyVercelFailure(401, undefined), { kind: "unavailable", reason: "invalid-key" });
	assert.deepEqual(
		classifyVercelFailure(403, {
			error: { message: "Token Pass-scoped keys can't read /v1/credits — use a standard AI Gateway API key" },
		}),
		{ kind: "unavailable", reason: "forbidden" },
	);
	assert.deepEqual(classifyVercelFailure(403, { error: { message: "Forbidden" } }), {
		kind: "unavailable",
		reason: "forbidden",
	});
	assert.deepEqual(classifyVercelFailure(403, { error: { message: "No active Vercel Token Pass for this team" } }), {
		kind: "unavailable",
		reason: "no-subscription",
	});
	assert.deepEqual(classifyVercelFailure(500, undefined), { kind: "error", reason: "http-500" });
});

test("fetches Vercel credits with the bearer key and answers a snapshot", async () => {
	let headers: Record<string, string> | undefined;
	const fetchImpl: FetchLike = async (url, init) => {
		assert.equal(url, VERCEL_TOKEN_PASS_USAGE_URL);
		headers = init.headers;
		return { ok: true, status: 200, json: async () => ACTIVE };
	};
	const answer = await fetchVercelTokenPassCredits(" ai_test_key ", fetchImpl, signal, () => 4321);
	assert.equal(headers?.authorization, "Bearer ai_test_key");
	assert.equal(headers?.accept, "application/json");
	assert.equal(answer.kind, "ok");
	if (answer.kind !== "ok") return;
	assert.equal(answer.snapshot.source, VERCEL_TOKEN_PASS_SOURCE);
	assert.equal(answer.snapshot.sourceLabel, VERCEL_TOKEN_PASS_SOURCE_LABEL);
	assert.equal(answer.snapshot.checkedAt, 4321);
	assert.equal(answer.snapshot.windows.length, 2);
	assert.equal(JSON.stringify(answer).includes("ai_test_key"), false);
});

test("reports missing keys, no Token Pass, null balance, HTTP, network, timeout and malformed answers", async () => {
	let calls = 0;
	const never: FetchLike = async () => {
		calls += 1;
		return { ok: true, status: 200, json: async () => ACTIVE };
	};
	assert.deepEqual(await fetchVercelTokenPassCredits("  ", never, signal), unavailable("missing-key"));
	assert.equal(calls, 0);

	const jsonFetch =
		(status: number, body: unknown): FetchLike =>
		async (url) => {
			assert.equal(url, VERCEL_TOKEN_PASS_USAGE_URL);
			return { ok: status >= 200 && status < 300, status, json: async () => body };
		};
	assert.deepEqual(
		await fetchVercelTokenPassCredits(
			"key",
			jsonFetch(403, {
				error: { message: "Token Pass-scoped keys can't read /v1/credits — use a standard AI Gateway API key" },
			}),
			signal,
		),
		unavailable("forbidden"),
	);
	assert.deepEqual(
		await fetchVercelTokenPassCredits("key", jsonFetch(200, { token_pass: null }), signal),
		unavailable("no-subscription"),
	);
	assert.deepEqual(
		await fetchVercelTokenPassCredits(
			"key",
			jsonFetch(200, { token_pass: { granted: 10, remaining: null, resets_at: null, window: null } }),
			signal,
		),
		failure("balance-unavailable"),
	);
	assert.deepEqual(
		await fetchVercelTokenPassCredits("key", jsonFetch(200, { token_pass: "bad" }), signal),
		failure("malformed"),
	);
	assert.deepEqual(await fetchVercelTokenPassCredits("key", jsonFetch(500, {}), signal), failure("http-500"));
	const paywalled: FetchLike = async (url) => {
		assert.equal(url, VERCEL_TOKEN_PASS_USAGE_URL);
		return { ok: false, status: 402, json: async () => ACTIVE };
	};
	const paywalledAnswer = await fetchVercelTokenPassCredits("key", paywalled, signal, () => 99);
	assert.equal(paywalledAnswer.kind, "ok");
	if (paywalledAnswer.kind === "ok") assert.equal(paywalledAnswer.snapshot.checkedAt, 99);
	assert.deepEqual(
		await fetchVercelTokenPassCredits(
			"key",
			jsonFetch(402, { error: { message: "No positive credit balance" } }),
			signal,
		),
		unavailable("no-token-pass"),
	);
	assert.deepEqual(
		await fetchVercelTokenPassCredits("key", jsonFetch(402, "nope"), signal),
		unavailable("no-token-pass"),
	);

	const failing: FetchLike = async () => {
		throw new Error("offline");
	};
	assert.deepEqual(await fetchVercelTokenPassCredits("key", failing, signal), failure("network"));

	const aborted = new AbortController();
	aborted.abort();
	const timingOut: FetchLike = async (_url, init) => {
		assert.equal(init.signal.aborted, true);
		throw new DOMException("timed out", "TimeoutError");
	};
	assert.deepEqual(await fetchVercelTokenPassCredits("key", timingOut, aborted.signal), failure("timeout"));

	const bodyAborted = new AbortController();
	const timingOutBody: FetchLike = async () => ({
		ok: true,
		status: 200,
		json: async () => {
			bodyAborted.abort();
			throw new DOMException("aborted", "AbortError");
		},
	});
	assert.deepEqual(await fetchVercelTokenPassCredits("key", timingOutBody, bodyAborted.signal), failure("timeout"));
});

test("maps provider kinds to their limits sources", () => {
	assert.equal(providerTypeFromKind("pi.providers.opencode-go"), "opencode-go");
	assert.equal(providerTypeFromKind("pi.providers.vercel-ai-gateway"), "vercel-ai-gateway");
	assert.equal(providerTypeFromKind("pi.providers.other"), "other");
	assert.equal(providerTypeFromKind("pi.sessions.agent"), undefined);
	assert.equal(sourceForProviderType("opencode-go")?.id, "opencode-go");
	assert.equal(sourceForProviderType("vercel-ai-gateway")?.id, "vercel-token-pass");
	assert.equal(sourceForProviderType("radius"), undefined);
});
