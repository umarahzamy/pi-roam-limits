// The limits plugin on the server: one route (`GET /x/umarahzamy.limits/usage`) maps the active model provider to a
// limits source and reads its endpoint with the provider's request auth resolved through the documented
// `ModelProvider.authorize` server interface (`pi.providers`). Only `auth.apiKey` is used, in memory, for the fixed
// usage endpoint; the plugin never reads private provider stores or secrets tables and never exposes a key. A short
// cache (15 s for a snapshot, 5 min for unavailable, nothing for errors) and in-flight sharing keep a page's poll and
// several tabs to one request per provider and source; an error carries only a reason.

import {
	type Ctx,
	contribute,
	defineFacet,
	type JsonValue,
	PI_WORKSPACE,
	type ThingId,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider, type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Http, ServerRuntime, Things, thingAs } from "@earendil-works/pi-roam/v1/server";
import type { LimitsAnswer } from "./contract.ts";
import { providerAuthFailure } from "./limits-auth.ts";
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

/** Fetches `source`'s limits with the provider's request-scoped API key. */
function fetchSource(source: LimitsSource, apiKey: string): Promise<LimitsAnswer> {
	const signal = AbortSignal.timeout(USAGE_TIMEOUT_MS);
	const fetchImpl = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }) =>
		fetch(url, init);
	if (source.id === OPENCODE_GO_SOURCE.id) return fetchOpenCodeGoUsage(apiKey, fetchImpl, signal);
	if (source.id === VERCEL_TOKEN_PASS_SOURCE.id) return fetchVercelTokenPassCredits(apiKey, fetchImpl, signal);
	return Promise.resolve({ kind: "error", source: source.id, sourceLabel: source.label, reason: "unknown-source" });
}

export default defineFacet((host) => {
	const states = new Map<string, SourceState>();
	contribute(host, limitsPlugin.id("usage"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const asProvider = thingAs(self, ModelProvider);
		const stateOf = (id: string): SourceState => {
			let state = states.get(id);
			if (state === undefined) {
				state = {};
				states.set(id, state);
			}
			return state;
		};
		/** Resolves provider `provider`'s request-scoped API key through the documented ModelProvider interface. */
		const resolveKey = async (
			provider: ProviderId,
			source: LimitsSource,
			ctx: Ctx,
		): Promise<{ readonly kind: "key"; readonly key: string } | LimitsAnswer> => {
			try {
				const key = await runtime.value.host.root(async (root) => {
					const ref = await asProvider({ workspace: PI_WORKSPACE, thing: provider }, root);
					if (ref.authorize === undefined) throw new Error("providers: authorize is not granted");
					const auth = await ref.authorize({}, root);
					return auth.auth.apiKey ?? "";
				}, ctx);
				if (key === "")
					return { kind: "unavailable", source: source.id, sourceLabel: source.label, reason: "missing-key" };
				return { kind: "key", key };
			} catch (error) {
				const failure = providerAuthFailure(error);
				return { kind: failure.kind, source: source.id, sourceLabel: source.label, reason: failure.reason };
			}
		};
		const read = (provider: ProviderId, source: LimitsSource, fresh: boolean, ctx: Ctx): Promise<LimitsAnswer> => {
			const cacheKey = `${source.id}:${provider}`;
			const state = stateOf(cacheKey);
			if (!fresh && state.cached !== undefined && Date.now() - state.cached.at < cacheMs(state.cached.answer))
				return Promise.resolve(state.cached.answer);
			if (state.running !== undefined) return state.running;
			const run = resolveKey(provider, source, ctx)
				.then((resolved) => {
					if (resolved.kind !== "key") return resolved;
					return fetchSource(source, resolved.key);
				})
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
							return read(provider as ProviderId, source, request.query.has("fresh"), ctx);
						};
						// The answer is plain JSON (readonly types only in TypeScript).
						return { kind: "json", value: (await answer()) as unknown as JsonValue };
					},
				},
			},
		});
	});
});
