// Every string the plugin shows a user lives here, so the wording is reviewable
// in one place and testable without starting pi.

import type { ModularModel } from "./catalog.ts";

export const BUNDLED_CATALOG_NOTICE =
	"Modular Cloud: using bundled catalog. Run /modular-refresh to update.";

export const MISSING_API_KEY =
	"Modular Cloud: no API key. Set MODULAR_API_KEY, set MODULAR_API_KEY_COMMAND, or run /login modular.";

export function describeRefreshFailure(age: string): string {
	return `Modular Cloud: refresh failed (api.modular.com unreachable). Keeping cached catalog from ${age}.`;
}

export function summarizeChanges(before: ModularModel[], after: ModularModel[]): string {
	const added = idsMissingFrom(after, before);
	const removed = idsMissingFrom(before, after);
	const total = `Modular Cloud: ${after.length} models`;

	if (!added.length && !removed.length) return `${total}, no changes.`;
	return [
		`${total}.`,
		added.length ? `Added ${added.join(", ")}.` : "",
		removed.length ? `Removed ${removed.join(", ")}.` : "",
	]
		.filter(Boolean)
		.join(" ");
}

function idsMissingFrom(source: ModularModel[], other: ModularModel[]): string[] {
	const known = new Set(other.map((model) => model.id));
	return source.map((model) => model.id).filter((id) => !known.has(id));
}
