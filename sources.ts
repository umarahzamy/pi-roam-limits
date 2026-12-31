// The limit sources the plugin knows, shared by the server (which env var to read and which provider kinds each
// source covers) and the page (the wording of a problem). No secrets live here; only the env var's name.

/** One limits source: its stable id, its name, the server env var holding its key, and the provider kinds it covers. */
export type LimitsSource = {
	readonly id: string;
	readonly label: string;
	readonly envVar: string;
	/** Where a person creates or replaces the key (for an expired-key message). */
	readonly keyConsole: string;
	/** What the person's plan is called (for a "no active ..." message). */
	readonly planLabel: string;
	/** pi-ai provider types (the suffix of a `pi.providers.<type>` kind) this source reads limits for. */
	readonly providerTypes: readonly string[];
};

/** OpenCode Go, whose usage endpoint answers the 5-hour, weekly and monthly windows. */
export const OPENCODE_GO_SOURCE = {
	id: "opencode-go",
	label: "OpenCode Go",
	envVar: "OPENCODE_API_KEY",
	keyConsole: "OpenCode Console",
	planLabel: "OpenCode Go subscription",
	providerTypes: ["opencode-go"],
} as const satisfies LimitsSource;

/** Vercel Token Pass, read through Vercel AI Gateway's credits endpoint. */
export const VERCEL_TOKEN_PASS_SOURCE = {
	id: "vercel-token-pass",
	label: "Vercel Token Pass",
	envVar: "AI_GATEWAY_API_KEY",
	keyConsole: "Vercel AI Gateway",
	planLabel: "Vercel Token Pass",
	providerTypes: ["vercel-ai-gateway"],
} as const satisfies LimitsSource;

/** Every source, in the order the plugin lists them. */
export const LIMITS_SOURCES: readonly LimitsSource[] = [OPENCODE_GO_SOURCE, VERCEL_TOKEN_PASS_SOURCE];

/** The source with `id`, if the plugin has one. */
export function sourceOf(id: string): LimitsSource | undefined {
	return LIMITS_SOURCES.find((source) => source.id === id);
}

/** The provider type of a model-provider thing kind (`pi.providers.opencode-go` → `opencode-go`). */
export function providerTypeFromKind(kind: string): string | undefined {
	const prefix = "pi.providers.";
	return kind.startsWith(prefix) ? kind.slice(prefix.length) : undefined;
}

/** The source covering a pi-ai provider type, if any. */
export function sourceForProviderType(providerType: string): LimitsSource | undefined {
	return LIMITS_SOURCES.find((source) => source.providerTypes.includes(providerType));
}
