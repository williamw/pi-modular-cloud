import assert from "node:assert/strict";
import { test } from "node:test";

import type { ModularModel } from "../src/catalog.ts";
import {
	BUNDLED_CATALOG_NOTICE,
	describeRefreshFailure,
	MISSING_API_KEY,
	summarizeChanges,
} from "../src/messages.ts";
import { describeAge } from "../src/resolve.ts";

const NOW = 1_700_000_000_000;

test("reports an unchanged catalog", () => {
	const models = fakeModels("minimax/minimax-m3", "z-ai/glm-5.2");
	assert.equal(summarizeChanges(models, models), "Modular Cloud: 2 models, no changes.");
});

test("reports additions and removals together", () => {
	assert.equal(
		summarizeChanges(fakeModels("openai/gpt-oss-120b"), fakeModels("z-ai/glm-5.2")),
		"Modular Cloud: 1 models. Added z-ai/glm-5.2. Removed openai/gpt-oss-120b.",
	);
});

test("reports additions alone without an empty removal clause", () => {
	assert.equal(
		summarizeChanges(fakeModels("z-ai/glm-5.2"), fakeModels("z-ai/glm-5.2", "minimax/minimax-m3")),
		"Modular Cloud: 2 models. Added minimax/minimax-m3.",
	);
});

test("reports a failed refresh with the cache age", () => {
	assert.equal(
		describeRefreshFailure(describeAge(NOW - 3 * 3_600_000, NOW)),
		"Modular Cloud: refresh failed (api.modular.com unreachable). Keeping cached catalog from 3h ago.",
	);
});

test("describes cache ages in readable units", () => {
	assert.equal(describeAge(NOW - 60_000, NOW), "less than an hour ago");
	assert.equal(describeAge(NOW - 3_600_000, NOW), "1h ago");
});

test("names every way to supply a key when none is set", () => {
	assert.equal(
		MISSING_API_KEY,
		"Modular Cloud: no API key. Set MODULAR_API_KEY, set MODULAR_API_KEY_COMMAND, or run /login modular.",
	);
});

test("points at the refresh command when falling back to the snapshot", () => {
	assert.equal(
		BUNDLED_CATALOG_NOTICE,
		"Modular Cloud: using bundled catalog. Run /modular-refresh to update.",
	);
});

function fakeModels(...ids: string[]): ModularModel[] {
	return ids.map((id) => ({ id }) as ModularModel);
}
