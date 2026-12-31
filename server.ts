// The limits plugin on the server: one route (`GET /x/umarahzamy.limits/usage`) maps the active model provider to a
// limits source and reads its endpoint with the source's env var from the server's environment. A short cache (15 s
// for a snapshot, 5 min for unavailable, nothing for errors) and in-flight sharing keep a page's poll and several tabs
// to one request per source; keys never leave the server and an error carries only a reason.

import { contribute, defineFacet, type JsonValue, type ThingId } from "@earendil-works/pi-roam/v1";
import { Http, Things } from "@earendil-works/pi-roam/v1/server";
import type { LimitsAnswer } from "./contract.ts";
import { fetchOpenCodeGoUsage, USAGE_TIMEOUT_MS } from "./limits-source.ts";
import { fetchVercelTokenPassCredits } from "./limits-vercel.ts";
import { limitsPlugin } from "./plugin.ts";
import {
	type LimitsSource,
	OPENCODE_GO_SOURCE,
	providerTypeFromKind,
	sourceForProviderType,
	VERCEL_TOKEN_PASS_SOURCE,
} from "./sources.ts";

/** How long a good answer is served without asking the source again. */
const CACHE_MS = 15_000;

/** How long an unavailable answer (missing/expired/invalid key, no subscription, forbidden) is served. */
const UNAVAILABLE_CACHE_MS = 5 * 60_000;

/** How long `answer` may be served from the cache; errors retry on the next request. */
function cacheMs(answer: LimitsAnswer): number {
	return answer.kind === "ok" ? CACHE_MS : answer.kind === "unavailable" ? UNAVAILABLE_CACHE_MS : 0;
}

type SourceState = {
	cached?: { readonly at: number; readonly answer: LimitsAnswer };
	running?: Promise<LimitsAnswer>;
};

/** Fetches `source`'s limits with its env var's key. */
function fetchSource(source: LimitsSource): Promise<LimitsAnswer> {
	const apiKey = process.env[source.envVar] ?? "";
	const signal = AbortSignal.timeout(USAGE_TIMEOUT_MS);
	const fetchImpl = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }) =>
		fetch(url, init);
	if (source.id === OPENCODE_GO_SOURCE.id) return fetchOpenCodeGoUsage(apiKey, fetchImpl, signal);
	if (source.id === VERCEL_TOKEN_PASS_SOURCE.id) return fetchVercelTokenPassCredits(apiKey, fetchImpl, signal);
	return Promise.resolve({ kind: "error", source: source.id, sourceLabel: source.label, reason: "unknown-source" });
}

export default defineFacet((host) => {
	contribute(host, limitsPlugin.id("usage"), (self) => {
		const states = new Map<string, SourceState>();
		const stateOf = (id: string): SourceState => {
			let state = states.get(id);
			if (state === undefined) {
				state = {};
				states.set(id, state);
			}
			return state;
		};
		const read = (source: LimitsSource, fresh: boolean): Promise<LimitsAnswer> => {
			const state = stateOf(source.id);
			if (!fresh && state.cached !== undefined && Date.now() - state.cached.at < cacheMs(state.cached.answer))
				return Promise.resolve(state.cached.answer);
			if (state.running !== undefined) return state.running;
			const run = fetchSource(source)
				.then((answer) => {
					state.cached = cacheMs(answer) > 0 ? { at: Date.now(), answer } : undefined;
					return answer;
				})
				.finally(() => {
					state.running = undefined;
				});
			state.running = run;
			return run;
		};
		self.contribute(Http, {
			routes: {
				[`GET ${limitsPlugin.route("usage")}`]: {
					handler: async (request, ctx) => {
						const provider = request.query.get("provider") ?? "";
						const answer = async (): Promise<LimitsAnswer> => {
							if (provider === "") return { kind: "untracked", provider };
							let kind: string | null | undefined;
							try {
								const things = await ctx.get(Things, {});
								kind = await things.kindOf({ thing: provider as ThingId }, ctx);
							} catch {
								kind = undefined;
							}
							const providerType = kind === null || kind === undefined ? undefined : providerTypeFromKind(kind);
							const source = providerType === undefined ? undefined : sourceForProviderType(providerType);
							if (source === undefined) return { kind: "untracked", provider };
							return read(source, request.query.has("fresh"));
						};
						// The answer is plain JSON (readonly types only in TypeScript).
						return { kind: "json", value: (await answer()) as unknown as JsonValue };
					},
				},
			},
		});
	});
});
