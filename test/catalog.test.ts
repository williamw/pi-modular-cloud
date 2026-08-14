import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildCatalog, parseContextWindow } from "../src/catalog.ts";

const consoleEntries = readFixture("console.json").models;
const servedIds = readFixture("served.json").data.map((model: { id: string }) => model.id);
const catalog = buildCatalog(consoleEntries, servedIds);
const byId = new Map(catalog.map((model) => [model.id, model]));

test("keeps every served chat model", () => {
	assert.deepEqual(
		[...byId.keys()].sort(),
		[
			"google/gemma-4-26b-a4b-it",
			"google/gemma-4-31b-it",
			"minimax/minimax-m3",
			"moonshotai/kimi-k2.7-code",
			"z-ai/glm-5.2",
		],
		"catalog should hold exactly the shared, live LLM models",
	);
});

test("drops served models that are not chat models", () => {
	// The served list includes this image model with nothing to distinguish it.
	assert.equal(byId.has("black-forest-labs/FLUX.2-klein-4B"), false);
});

test("drops console models that are not served", () => {
	assert.equal(byId.has("deepseek-ai/DeepSeek-V4-Pro"), false);
});

test("joins across a vendor prefix mismatch", () => {
	// The console calls this `zai-org/GLM-5.2`; only the served id works.
	assert.equal(byId.get("z-ai/glm-5.2")?.name, "GLM-5.2 · Zhipu AI · 1M");
});

test("describes a model from console metadata", () => {
	assert.deepEqual(byId.get("moonshotai/kimi-k2.7-code"), {
		id: "moonshotai/kimi-k2.7-code",
		name: "Kimi K2.7 Code · Moonshot AI · 256K",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 262144,
		maxTokens: 16384,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		compat: { supportsDeveloperRole: false },
	});
});

test("marks text-only models as text-only", () => {
	assert.deepEqual(byId.get("z-ai/glm-5.2")?.input, ["text"]);
});

test("parses context window labels", () => {
	assert.equal(parseContextWindow("1M"), 1048576);
	assert.equal(parseContextWindow("256K"), 262144);
	assert.equal(parseContextWindow(""), 131072, "unknown labels fall back to 128K");
});

function readFixture(name: string) {
	return JSON.parse(readFileSync(fileURLToPath(new URL(`fixtures/${name}`, import.meta.url)), "utf8"));
}
