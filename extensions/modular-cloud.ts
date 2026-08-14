import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import {
	buildCatalog,
	type ConsoleEntry,
	fetchConsoleEntries,
	fetchServedIds,
	type ModularModel,
} from "../src/catalog.ts";
import {
	BUNDLED_CATALOG_NOTICE,
	describeRefreshFailure,
	MISSING_API_KEY,
	summarizeChanges,
} from "../src/messages.ts";
import {
	CACHE_PATH,
	type CachedSources,
	describeAge,
	isFresh,
	readCache,
	resolveApiKey,
	writeCache,
} from "../src/resolve.ts";

const BASE_URL = "https://api.modular.com/v1";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const SNAPSHOT_PATH = fileURLToPath(new URL("../catalog.snapshot.json", import.meta.url));

type Sources = CachedSources & { source: "cache" | "live" | "snapshot" };

export default async function registerModularCloud(pi: ExtensionAPI): Promise<void> {
	let sources = await loadSources();
	registerProvider(pi, sources);

	pi.registerCommand("modular-refresh", {
		description: "Refresh the Modular Cloud model catalog",
		handler: async (_args, ctx) => {
			const previous = sources;
			const refreshed = await fetchSources();

			if (!refreshed) {
				ctx.ui.notify(await explainFailedRefresh(previous), "info");
				return;
			}

			sources = refreshed;
			registerProvider(pi, sources);
			ctx.ui.notify(summarizeChanges(modelsOf(previous), modelsOf(sources)), "info");
		},
	});

	if (sources.source === "snapshot") {
		pi.on("session_start", (_event, ctx) => {
			ctx.ui.notify(BUNDLED_CATALOG_NOTICE, "info");
		});
	}
}

function registerProvider(pi: ExtensionAPI, sources: Sources): void {
	pi.registerProvider("modular", {
		name: "Modular Cloud",
		baseUrl: BASE_URL,
		api: "openai-completions",
		// Omitted when unresolved so pi falls back to /login or --api-key.
		...(sources.apiKey ? { apiKey: sources.apiKey } : {}),
		models: modelsOf(sources),
	});
}

function modelsOf(sources: CachedSources): ModularModel[] {
	return buildCatalog(sources.entries, sources.servedIds);
}

// Warm launches must cost nothing: a fresh cache means no HTTPS request and no
// key command, so `op read` never prompts for Touch ID on a normal start.
async function loadSources(): Promise<Sources> {
	const cached = await readCache(CACHE_PATH);
	if (cached && isFresh(cached, CACHE_TTL_MS, Date.now())) {
		return { ...cached, source: "cache" };
	}
	if (isOffline()) {
		return cached ? { ...cached, source: "cache" } : await loadSnapshot();
	}

	const refreshed = await fetchSources();
	if (refreshed) return refreshed;

	// A stale catalog beats a failed launch.
	return cached ? { ...cached, source: "cache" } : await loadSnapshot();
}

async function fetchSources(): Promise<Sources | undefined> {
	const apiKey = await resolveApiKey();
	if (!apiKey) return undefined;

	try {
		const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
		const [entries, servedIds] = await Promise.all([
			fetchConsoleEntries(signal),
			fetchServedIds(BASE_URL, apiKey, signal),
		]);
		if (!buildCatalog(entries, servedIds).length) return undefined;

		const fetched: CachedSources = { entries, servedIds, apiKey, fetchedAt: Date.now() };
		await writeCache(CACHE_PATH, fetched);
		return { ...fetched, source: "live" };
	} catch {
		return undefined;
	}
}

async function loadSnapshot(): Promise<Sources> {
	const snapshot = JSON.parse(await readFile(SNAPSHOT_PATH, "utf8")) as {
		entries: ConsoleEntry[];
		servedIds: string[];
	};
	return { ...snapshot, fetchedAt: 0, source: "snapshot" };
}

function isOffline(): boolean {
	return process.env.PI_OFFLINE === "1" || process.argv.includes("--offline");
}

async function explainFailedRefresh(previous: Sources): Promise<string> {
	return (await resolveApiKey())
		? describeRefreshFailure(describeAge(previous.fetchedAt, Date.now()))
		: MISSING_API_KEY;
}
