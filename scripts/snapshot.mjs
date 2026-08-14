// Regenerates catalog.snapshot.json, the fallback catalog used when pi starts
// with no cache and no reachable network. Run this when Modular's shared
// endpoints change, then commit the result.
//
//   MODULAR_API_KEY=... npm run snapshot

import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { buildCatalog, fetchConsoleEntries, fetchServedIds } from "../src/catalog.ts";

import { resolveApiKey } from "../src/resolve.ts";

const BASE_URL = "https://api.modular.com/v1";
const SNAPSHOT_PATH = fileURLToPath(new URL("../catalog.snapshot.json", import.meta.url));

const apiKey = await resolveApiKey();
if (!apiKey) {
	console.error("No API key. Set MODULAR_API_KEY or MODULAR_API_KEY_COMMAND.");
	process.exit(1);
}

const signal = AbortSignal.timeout(15_000);
const [entries, servedIds] = await Promise.all([
	fetchConsoleEntries(signal),
	fetchServedIds(BASE_URL, apiKey, signal),
]);
// The snapshot stores Modular's raw answers, matching the runtime cache, so the
// described models are always built by the current code.
await writeFile(SNAPSHOT_PATH, `${JSON.stringify({ entries, servedIds }, null, "\t")}\n`);

const models = buildCatalog(entries, servedIds);
console.log(`Wrote ${models.length} models to catalog.snapshot.json`);
for (const model of models) console.log(`  ${model.id}`);
