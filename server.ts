// The limits plugin on the server: one route (`GET /x/umarahzamy.limits/usage`) maps the active model provider to a
// limits source and reads its endpoint with the source's env var. Keys follow Pi's login shell environment (through
// `ShellVariableFollowers`) and fall back to the server process environment; a shell change clears that source's
// cache. A short cache (15 s for a snapshot, 5 min for unavailable, nothing for errors) and in-flight sharing keep a
// page's poll and several tabs to one request per source; keys never leave the server and an error carries only a
// reason.

import { contribute, defineFacet, type JsonValue, type ThingId } from "@earendil-works/pi-roam/v1";
import { Http, Things } from "@earendil-works/pi-roam/v1/server";
import { ShellVariableFollowers } from "@earendil-works/pi-roam/v1/server/shell-env";
import type { LimitsAnswer } from "./contract.ts";
import { resolveApiKey } from "./limits-keys.ts";
import { fetchOpenCodeGoUsage, USAGE_TIMEOUT_MS } from "./limits-source.ts";
import { fetchVercelTokenPassCredits } from "./limits-vercel.ts";
import { limitsPlugin } from "./plugin.ts";
import {
	LIMITS_SOURCES,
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

/** The env vars the plugin follows from the login shell. */
const KEY_VARIABLES: readonly string[] = LIMITS_SOURCES.map((source) => source.envVar);

/** Fetches `source`'s limits with its env var's key (login shell first, else the server environment). */
function fetchSource(source: LimitsSource, shellKeys: ReadonlyMap<string, string>): Promise<LimitsAnswer> {
	const apiKey = resolveApiKey(source.envVar, shellKeys, process.env);
	const signal = AbortSignal.timeout(USAGE_TIMEOUT_MS);
	const fetchImpl = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }) =>
		fetch(url, init);
	if (source.id === OPENCODE_GO_SOURCE.id) return fetchOpenCodeGoUsage(apiKey, fetchImpl, signal);
	if (source.id === VERCEL_TOKEN_PASS_SOURCE.id) return fetchVercelTokenPassCredits(apiKey, fetchImpl, signal);
	return Promise.resolve({ kind: "error", source: source.id, sourceLabel: source.label, reason: "unknown-source" });
}

export default defineFacet((host) => {
	/** Keys last read by the shell environment plugin (`undefined`/unset entries are removed). */
	const shellKeys = new Map<string, string>();
	const states = new Map<string, SourceState>();
	const forgetSourceFor = (envVar: string): void => {
		const source = LIMITS_SOURCES.find((candidate) => candidate.envVar === envVar);
		if (source !== undefined) states.delete(source.id);
	};
	contribute(host, limitsPlugin.id("variables"), (self) => {
		const names = self.writable<readonly string[]>(KEY_VARIABLES);
		self.contribute(ShellVariableFollowers, [
			{
				follower: limitsPlugin.id("variables"),
				names,
				changed: async (name, value) => {
					if (value === undefined || value === "") shellKeys.delete(name);
					else shellKeys.set(name, value);
					forgetSourceFor(name);
				},
				notFollowed: async (variables) => {
					for (const name of variables) shellKeys.delete(name);
					for (const name of variables) forgetSourceFor(name);
				},
			},
		]);
	});
	contribute(host, limitsPlugin.id("usage"), (self) => {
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
			const run = fetchSource(source, shellKeys)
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
