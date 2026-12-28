// The limits plugin on the server: one route (`GET /x/umarahzamy.limits/usage`) reads the OpenCode Go usage endpoint
// with OPENCODE_API_KEY from the server's environment. A short cache and in-flight sharing keep a page's poll and
// several tabs to one request; the key never leaves the server and an error carries only a reason.

import { contribute, defineFacet, type JsonValue } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import type { LimitsAnswer } from "./contract.ts";
import { fetchOpenCodeGoUsage, USAGE_TIMEOUT_MS } from "./limits-source.ts";
import { limitsPlugin } from "./plugin.ts";

/** How long a good answer is served without asking OpenCode again. */
const CACHE_MS = 15_000;

export default defineFacet((host) => {
	contribute(host, limitsPlugin.id("usage"), (self) => {
		let cached: { readonly at: number; readonly answer: LimitsAnswer } | undefined;
		let running: Promise<LimitsAnswer> | undefined;
		const load = async (): Promise<LimitsAnswer> => {
			const answer = await fetchOpenCodeGoUsage(
				process.env.OPENCODE_API_KEY ?? "",
				(url, init) => fetch(url, init),
				AbortSignal.timeout(USAGE_TIMEOUT_MS),
			);
			cached = answer.kind === "ok" ? { at: Date.now(), answer } : undefined;
			return answer;
		};
		const read = (fresh: boolean): Promise<LimitsAnswer> => {
			if (!fresh && cached !== undefined && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.answer);
			if (running !== undefined) return running;
			running = load().finally(() => {
				running = undefined;
			});
			return running;
		};
		self.contribute(Http, {
			routes: {
				[`GET ${limitsPlugin.route("usage")}`]: {
					handler: async (request) => {
						const answer = await read(request.query.has("fresh"));
						// The answer is plain JSON (readonly types only in TypeScript).
						return { kind: "json", value: answer as unknown as JsonValue };
					},
				},
			},
		});
	});
});
