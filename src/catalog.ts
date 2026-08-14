// Modular Cloud publishes its model list in two places, and neither one is
// sufficient alone:
//
//   console.modular.com/api/v1/docs/models  — rich metadata, but `model_id` is
//     the Hugging Face repo name, which is NOT always the inference id
//     (GLM-5.2 is `zai-org/GLM-5.2` here and `z-ai/glm-5.2` at the API).
//   api.modular.com/v1/models — canonical inference ids, but no metadata at
//     all, and it includes image models that cannot serve chat completions.
//
// So the served list decides which ids exist, and the console catalog decides
// which of those are chat models and describes them.

export type ModularModel = {
	id: string;
	name: string;
	reasoning: boolean;
	input: ("text" | "image")[];
	contextWindow: number;
	maxTokens: number;
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	compat: { supportsDeveloperRole: boolean };
};

export type ConsoleEntry = {
	display_name: string;
	model_id: string;
	provider: string;
	modalities: string[];
	context_window: string;
	tags: string[] | null;
	shared_endpoint: boolean;
	live: boolean;
};

export const CONSOLE_CATALOG_URL = "https://console.modular.com/api/v1/docs/models";

// Modular writes context windows as display strings. Map them to the
// power-of-two values the underlying servers actually use.
const CONTEXT_WINDOW_BY_LABEL: Record<string, number> = {
	"128K": 131072,
	"256K": 262144,
	"262K": 262144,
	"1M": 1048576,
	"10M": 10485760,
};
const DEFAULT_CONTEXT_WINDOW = 131072;
const DEFAULT_MAX_TOKENS = 16384;

// Modular publishes no pricing on either endpoint, so pi reports $0.00. Set
// real rates per model with `modelOverrides` in ~/.pi/agent/models.json.
const UNKNOWN_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

// Modular's OpenAI-compatible endpoint takes the system prompt as `system`, not
// `developer`. pi only accepts compat per model, not per provider.
const MODULAR_COMPAT = { supportsDeveloperRole: false };

export function buildCatalog(entries: ConsoleEntry[], servedIds: string[]): ModularModel[] {
	const chatModels = new Map(
		entries.filter(isSharedChatModel).map((entry) => [joinKey(entry.model_id), entry]),
	);

	return servedIds
		.map((id) => ({ id, entry: chatModels.get(joinKey(id)) }))
		.filter((match): match is { id: string; entry: ConsoleEntry } => match.entry !== undefined)
		.map(({ id, entry }) => describeModel(id, entry));
}

// The console lists everything Modular has ever announced. Only shared, live
// LLM entries are reachable as chat models on the public endpoint.
function isSharedChatModel(entry: ConsoleEntry): boolean {
	return entry.shared_endpoint && entry.live && entry.modalities.includes("LLM");
}

// The two sources agree on the last path segment once case is normalized, even
// where the vendor prefix differs (`zai-org/GLM-5.2` vs `z-ai/glm-5.2`).
function joinKey(modelId: string): string {
	return modelId.split("/").pop()!.toLowerCase();
}

function describeModel(id: string, entry: ConsoleEntry): ModularModel {
	return {
		id,
		name: `${entry.display_name} · ${entry.provider} · ${entry.context_window}`,
		reasoning: entry.tags?.includes("Reasoning") ?? false,
		input: entry.modalities.includes("Vision") ? ["text", "image"] : ["text"],
		contextWindow: parseContextWindow(entry.context_window),
		maxTokens: DEFAULT_MAX_TOKENS,
		cost: UNKNOWN_COST,
		compat: MODULAR_COMPAT,
	};
}

export function parseContextWindow(label: string): number {
	return CONTEXT_WINDOW_BY_LABEL[label] ?? DEFAULT_CONTEXT_WINDOW;
}

// This endpoint serves valid JSON under an HTTP 404, so response status is
// deliberately ignored. Checking `response.ok` here would break the plugin.
export async function fetchConsoleEntries(signal: AbortSignal): Promise<ConsoleEntry[]> {
	const response = await fetch(CONSOLE_CATALOG_URL, { signal });
	const payload = (await response.json()) as { models?: ConsoleEntry[] };
	if (!payload.models?.length) throw new Error("Modular console catalog returned no models");
	return payload.models;
}

export async function fetchServedIds(
	baseUrl: string,
	apiKey: string,
	signal: AbortSignal,
): Promise<string[]> {
	const response = await fetch(`${baseUrl}/models`, {
		headers: { Authorization: `Bearer ${apiKey}` },
		signal,
	});
	if (!response.ok) throw new Error(`Modular model list failed with HTTP ${response.status}`);
	const payload = (await response.json()) as { data?: { id: string }[] };
	if (!payload.data?.length) throw new Error("Modular model list returned no models");
	return payload.data.map((model) => model.id);
}
