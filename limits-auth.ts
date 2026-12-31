// Maps a provider authorization failure (thrown by `ModelProvider.authorize`) to the limits answer's value-free reason.
// Never reads, copies or logs a key, token or provider error text.

import { PluginError } from "@earendil-works/pi-roam/v1";

/** A provider authorization failure as the usage route reports it: an unavailable provider or a temporary error. */
export type ProviderAuthFailure = {
	readonly kind: "unavailable" | "error";
	readonly reason: string;
};

/** Provider error codes that mean the key/login is a handled unavailable state, with the limits reason to show. */
const UNAVAILABLE: Readonly<Record<string, string>> = {
	"pi.providers.key-missing": "missing-key",
	"pi.providers.key-stopped": "missing-key",
	"pi.providers.key-failed": "key-failed",
	"pi.providers.sign-in-again": "sign-in-again",
	"pi.providers.address-changed": "sign-in-again",
	"pi.providers.credential-invalid": "sign-in-again",
	"pi.providers.needs-model": "configured-provider",
};

/** Maps an error from `ModelProvider.authorize` to a value-free limits answer failure. */
export function providerAuthFailure(error: unknown): ProviderAuthFailure {
	const code = error instanceof PluginError ? error.code : "";
	const reason = UNAVAILABLE[code];
	if (reason !== undefined) return { kind: "unavailable", reason };
	if (code === "pi.providers.key-slow") return { kind: "error", reason: "timeout" };
	return { kind: "error", reason: "provider-auth" };
}
