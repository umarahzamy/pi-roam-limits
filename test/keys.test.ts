import assert from "node:assert/strict";
import test from "node:test";
import { resolveApiKey } from "../limits-keys.ts";

test("prefers the followed login shell key over the server environment", () => {
	const shell = new Map([["AI_GATEWAY_API_KEY", "shell_key"]]);
	assert.equal(resolveApiKey("AI_GATEWAY_API_KEY", shell, { AI_GATEWAY_API_KEY: "server_key" }), "shell_key");
	assert.equal(resolveApiKey("OPENCODE_API_KEY", shell, { OPENCODE_API_KEY: "server_key" }), "server_key");
});

test("falls back to the server environment when the shell key is missing, empty or no longer followed", () => {
	assert.equal(resolveApiKey("OPENCODE_API_KEY", new Map(), { OPENCODE_API_KEY: "server_key" }), "server_key");
	assert.equal(
		resolveApiKey("OPENCODE_API_KEY", new Map([["OPENCODE_API_KEY", ""]]), { OPENCODE_API_KEY: "server_key" }),
		"server_key",
	);
	assert.equal(resolveApiKey("OPENCODE_API_KEY", new Map(), {}), "");
	assert.equal(resolveApiKey("OPENCODE_API_KEY", new Map(), { OPENCODE_API_KEY: "" }), "");
});
