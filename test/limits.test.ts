import assert from "node:assert/strict";
import test from "node:test";
import { clampPercent, countdown, semanticOf } from "../limits-format.ts";
import {
	classifyOpenCodeFailure,
	type FetchLike,
	fetchOpenCodeGoUsage,
	OPENCODE_GO_SOURCE,
	OPENCODE_GO_SOURCE_LABEL,
	OPENCODE_GO_USAGE_URL,
	parseOpenCodeGoUsage,
} from "../limits-source.ts";

/** The live answer the endpoint gave on 2026-12-28, kept as the fixture. */
const SOURCE = { source: "opencode-go", sourceLabel: "OpenCode Go" };
const unavailable = (reason: string) => ({ kind: "unavailable", ...SOURCE, reason });
const failure = (reason: string) => ({ kind: "error", ...SOURCE, reason });
const LIVE = {
	usage: {
		rolling: { status: "ok", percent: 9, resetsAt: "2026-12-28T13:45:56.000Z" },
		weekly: { percent: 3, resetsAt: "2027-01-04T00:00:00.000Z" },
		monthly: { percent: 86, resetsAt: "2026-12-30T11:31:38.000Z" },
	},
};

const signal = new AbortController().signal;

function fakeFetch(respond: () => Promise<{ ok: boolean; status: number; body?: unknown }>): FetchLike {
	return async (url) => {
		assert.equal(url, OPENCODE_GO_USAGE_URL);
		const answer = await respond();
		return {
			ok: answer.ok,
			status: answer.status,
			json: async () => {
				if (answer.body === undefined) throw new Error("no body");
				return answer.body;
			},
		};
	};
}

test("clamps used shares to 0..100 and bands them like the chat context meter", () => {
	assert.equal(clampPercent(-5), 0);
	assert.equal(clampPercent(125), 100);
	assert.equal(clampPercent(Number.NaN), 0);
	assert.equal(semanticOf(0), "neutral");
	assert.equal(semanticOf(79.9), "neutral");
	assert.equal(semanticOf(80), "warning");
	assert.equal(semanticOf(94.9), "warning");
	assert.equal(semanticOf(95), "negative");
	assert.equal(semanticOf(100), "negative");
	assert.equal(semanticOf(125), "negative");
});

test("counts down to a reset in at most two units", () => {
	assert.equal(countdown(1000, 1000), "now");
	assert.equal(countdown(999, 1000), "now");
	assert.equal(countdown(45_000, 0), "45s");
	assert.equal(countdown(60_000, 0), "1m");
	assert.equal(countdown(90_000, 0), "1m");
	assert.equal(countdown(3_600_000, 0), "1h");
	assert.equal(countdown(6_420_000, 0), "1h 47m");
	assert.equal(countdown(172_800_000, 0), "2d");
	assert.equal(countdown(5 * 86_400_000 + 3 * 3_600_000, 0), "5d 3h");
});

test("maps OpenCode Go's usage answer to the three windows, clamped and ordered", () => {
	const windows = parseOpenCodeGoUsage(LIVE);
	assert.deepEqual(windows, [
		{ kind: "session", label: "5-hour", usedPercent: 9, resetsAt: "2026-12-28T13:45:56.000Z" },
		{ kind: "weekly", label: "Weekly", usedPercent: 3, resetsAt: "2027-01-04T00:00:00.000Z" },
		{ kind: "monthly", label: "Monthly", usedPercent: 86, resetsAt: "2026-12-30T11:31:38.000Z" },
	]);
	const clamped = parseOpenCodeGoUsage({
		usage: {
			rolling: { percent: 125, resetsAt: "2026-12-28T13:45:56.000Z" },
			weekly: { percent: -2, resetsAt: "2027-01-04T00:00:00.000Z" },
			monthly: { percent: 50, resetsAt: "2026-12-30T11:31:38.000Z" },
		},
	});
	assert.equal(clamped?.[0]?.usedPercent, 100);
	assert.equal(clamped?.[1]?.usedPercent, 0);
});

test("rejects malformed usage answers", () => {
	assert.equal(parseOpenCodeGoUsage(undefined), undefined);
	assert.equal(parseOpenCodeGoUsage({}), undefined);
	assert.equal(parseOpenCodeGoUsage({ usage: {} }), undefined);
	assert.equal(
		parseOpenCodeGoUsage({ ...LIVE, usage: { ...LIVE.usage, weekly: { percent: "3", resetsAt: "later" } } }),
		undefined,
	);
	assert.equal(
		parseOpenCodeGoUsage({ ...LIVE, usage: { ...LIVE.usage, rolling: { percent: 9, resetsAt: "not a date" } } }),
		undefined,
	);
});

test("fetches the usage with the bearer key and answers a snapshot", async () => {
	let headers: Record<string, string> | undefined;
	const fetchImpl: FetchLike = async (url, init) => {
		assert.equal(url, OPENCODE_GO_USAGE_URL);
		headers = init.headers;
		return { ok: true, status: 200, json: async () => LIVE };
	};
	const answer = await fetchOpenCodeGoUsage(" oc_test_key ", fetchImpl, signal, () => 1234);
	assert.equal(headers?.authorization, "Bearer oc_test_key");
	assert.equal(headers?.accept, "application/json");
	assert.deepEqual(answer, {
		kind: "ok",
		snapshot: {
			source: OPENCODE_GO_SOURCE,
			sourceLabel: OPENCODE_GO_SOURCE_LABEL,
			checkedAt: 1234,
			windows: [
				{ kind: "session", label: "5-hour", usedPercent: 9, resetsAt: "2026-12-28T13:45:56.000Z" },
				{ kind: "weekly", label: "Weekly", usedPercent: 3, resetsAt: "2027-01-04T00:00:00.000Z" },
				{ kind: "monthly", label: "Monthly", usedPercent: 86, resetsAt: "2026-12-30T11:31:38.000Z" },
			],
		},
	});
	assert.equal(JSON.stringify(answer).includes("oc_test_key"), false);
});

test("classifies OpenCode's 401 and 403 bodies: expired, invalid, no subscription, forbidden", () => {
	const expiredBody = {
		error: {
			type: "authentication_error",
			code: "api_key_expired",
			message:
				"This API key has expired. Create a new API key in OpenCode Console and replace it in your client or secret store. Signing in again will not renew this key.",
		},
	};
	const invalidBody = { type: "error", error: { type: "AuthError", message: "Unauthorized" } };
	const invalidModelsBody = { error: { type: "authentication_error", message: "Invalid credential" } };
	const noSubBody = {
		error: { type: "permission_error", message: "This workspace does not have an active OpenCode Go subscription." },
	};
	const plainForbidden = { error: { type: "permission_error", message: "Forbidden" } };
	assert.deepEqual(classifyOpenCodeFailure(401, expiredBody), { kind: "unavailable", reason: "expired-key" });
	assert.deepEqual(classifyOpenCodeFailure(401, invalidBody), { kind: "unavailable", reason: "invalid-key" });
	assert.deepEqual(classifyOpenCodeFailure(401, invalidModelsBody), { kind: "unavailable", reason: "invalid-key" });
	assert.deepEqual(classifyOpenCodeFailure(401, undefined), { kind: "unavailable", reason: "invalid-key" });
	assert.deepEqual(classifyOpenCodeFailure(403, noSubBody), { kind: "unavailable", reason: "no-subscription" });
	assert.deepEqual(classifyOpenCodeFailure(403, plainForbidden), { kind: "unavailable", reason: "forbidden" });
	assert.deepEqual(
		classifyOpenCodeFailure(403, {
			error: { type: "permission_error", message: "This key explains no permissions" },
		}),
		{ kind: "unavailable", reason: "forbidden" },
	);
	assert.deepEqual(classifyOpenCodeFailure(500, undefined), { kind: "error", reason: "http-500" });
});

test("reports a missing key, expired/invalid keys, no subscription, HTTP/network failures and malformed bodies", async () => {
	let calls = 0;
	const never: FetchLike = async () => {
		calls += 1;
		return { ok: true, status: 200, json: async () => LIVE };
	};
	assert.deepEqual(await fetchOpenCodeGoUsage("  ", never, signal), unavailable("missing-key"));
	assert.equal(calls, 0);

	const expired: FetchLike = async () => ({
		ok: false,
		status: 401,
		json: async () => ({
			error: {
				type: "authentication_error",
				code: "api_key_expired",
				message: "This API key has expired. Create a new API key in OpenCode Console.",
			},
		}),
	});
	assert.deepEqual(await fetchOpenCodeGoUsage("key", expired, signal), unavailable("expired-key"));

	const invalid: FetchLike = async () => ({
		ok: false,
		status: 401,
		json: async () => ({ type: "error", error: { type: "AuthError", message: "Unauthorized" } }),
	});
	assert.deepEqual(await fetchOpenCodeGoUsage("key", invalid, signal), unavailable("invalid-key"));

	const noSub: FetchLike = async () => ({
		ok: false,
		status: 403,
		json: async () => ({ error: { type: "permission_error", message: "No active OpenCode Go subscription" } }),
	});
	assert.deepEqual(await fetchOpenCodeGoUsage("key", noSub, signal), unavailable("no-subscription"));
	assert.deepEqual(
		await fetchOpenCodeGoUsage(
			"key",
			fakeFetch(async () => ({ ok: false, status: 403 })),
			signal,
		),
		unavailable("forbidden"),
	);
	assert.deepEqual(
		await fetchOpenCodeGoUsage(
			"key",
			fakeFetch(async () => ({ ok: false, status: 500 })),
			signal,
		),
		failure("http-500"),
	);
	assert.deepEqual(
		await fetchOpenCodeGoUsage(
			"key",
			fakeFetch(async () => ({ ok: true, status: 200 })),
			signal,
		),
		failure("malformed"),
	);
	assert.deepEqual(
		await fetchOpenCodeGoUsage(
			"key",
			fakeFetch(async () => ({ ok: true, status: 200, body: { usage: {} } })),
			signal,
		),
		failure("malformed"),
	);
	const failing: FetchLike = async () => {
		throw new Error("offline");
	};
	assert.deepEqual(await fetchOpenCodeGoUsage("key", failing, signal), failure("network"));
	const aborted = new AbortController();
	aborted.abort();
	const timingOut: FetchLike = async (_url, init) => {
		assert.equal(init.signal.aborted, true);
		throw new DOMException("timed out", "TimeoutError");
	};
	assert.deepEqual(await fetchOpenCodeGoUsage("key", timingOut, aborted.signal), failure("timeout"));
	const bodyAborted = new AbortController();
	const timingOutBody: FetchLike = async () => ({
		ok: true,
		status: 200,
		json: async () => {
			bodyAborted.abort();
			throw new DOMException("aborted", "AbortError");
		},
	});
	assert.deepEqual(await fetchOpenCodeGoUsage("key", timingOutBody, bodyAborted.signal), failure("timeout"));
});
