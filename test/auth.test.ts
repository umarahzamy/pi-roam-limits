import assert from "node:assert/strict";
import test from "node:test";
import { PluginError } from "@earendil-works/pi-roam/v1";
import { providerAuthFailure } from "../limits-auth.ts";

const providerError = (code: string) => new PluginError(`pi.providers.${code}`, "provider failure");

test("maps provider key and sign-in failures to handled unavailable reasons", () => {
	assert.deepEqual(providerAuthFailure(providerError("key-missing")), { kind: "unavailable", reason: "missing-key" });
	assert.deepEqual(providerAuthFailure(providerError("key-stopped")), { kind: "unavailable", reason: "missing-key" });
	assert.deepEqual(providerAuthFailure(providerError("key-failed")), { kind: "unavailable", reason: "key-failed" });
	assert.deepEqual(providerAuthFailure(providerError("sign-in-again")), {
		kind: "unavailable",
		reason: "sign-in-again",
	});
	assert.deepEqual(providerAuthFailure(providerError("address-changed")), {
		kind: "unavailable",
		reason: "sign-in-again",
	});
	assert.deepEqual(providerAuthFailure(providerError("credential-invalid")), {
		kind: "unavailable",
		reason: "sign-in-again",
	});
	assert.deepEqual(providerAuthFailure(providerError("needs-model")), {
		kind: "unavailable",
		reason: "configured-provider",
	});
});

test("maps timeouts and unknown provider failures to temporary errors", () => {
	assert.deepEqual(providerAuthFailure(providerError("key-slow")), { kind: "error", reason: "timeout" });
	assert.deepEqual(providerAuthFailure(providerError("auth-failed")), { kind: "error", reason: "provider-auth" });
	assert.deepEqual(providerAuthFailure(new Error("boom")), { kind: "error", reason: "provider-auth" });
});
