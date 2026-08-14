import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import type { ConsoleEntry } from "./catalog.ts";

const execFileAsync = promisify(execFile);

// Only Modular's raw answers are cached, never the described models. Metadata
// we decide ourselves — compat flags, cost, max tokens — is applied on every
// load, so upgrading this package fixes a bad flag immediately instead of
// waiting for the cache to expire.
export type CachedSources = {
	entries: ConsoleEntry[];
	servedIds: string[];
	apiKey?: string;
	fetchedAt: number;
};

export const CACHE_PATH = join(homedir(), ".pi", "agent", "modular-cloud", "cache.json");
const AUTH_PATH = join(homedir(), ".pi", "agent", "auth.json");
const KEY_COMMAND_TIMEOUT_MS = 10_000;

// pi resolves `!command` api keys on every request with no caching, and
// `op read` can prompt for Touch ID. So the key is resolved once here and
// handed to pi as a literal instead.
export async function resolveApiKey(): Promise<string | undefined> {
	return (
		process.env.MODULAR_API_KEY?.trim() ||
		(await runKeyCommand(process.env.MODULAR_API_KEY_COMMAND)) ||
		(await readStoredApiKey())
	);
}

async function runKeyCommand(command: string | undefined): Promise<string | undefined> {
	if (!command) return undefined;
	try {
		const { stdout } = await execFileAsync("sh", ["-c", command], {
			timeout: KEY_COMMAND_TIMEOUT_MS,
		});
		return stdout.trim() || undefined;
	} catch {
		// A missing 1Password session must never block pi from starting.
		return undefined;
	}
}

// Set by `/login modular`. auth.json is keyed by provider id.
async function readStoredApiKey(): Promise<string | undefined> {
	const auth = await readJson<Record<string, { type?: string; key?: string }>>(AUTH_PATH);
	return auth?.modular?.key?.trim() || undefined;
}

export async function readCache(path: string): Promise<CachedSources | undefined> {
	const cache = await readJson<CachedSources>(path);
	if (!cache?.entries?.length || !cache.servedIds?.length) return undefined;
	if (typeof cache.fetchedAt !== "number") return undefined;
	return cache;
}

// Written 0600 because it holds a resolved API key, and via rename so two pi
// instances starting at once cannot read a half-written file.
export async function writeCache(path: string, cache: CachedSources): Promise<void> {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const staging = `${path}.${process.pid}.tmp`;
	await writeFile(staging, `${JSON.stringify(cache, null, "\t")}\n`, { mode: 0o600 });
	await rename(staging, path);
}

export function isFresh(cache: CachedSources, ttlMs: number, now: number): boolean {
	return now - cache.fetchedAt < ttlMs;
}

export function describeAge(fetchedAt: number, now: number): string {
	const hours = Math.floor((now - fetchedAt) / 3_600_000);
	if (hours < 1) return "less than an hour ago";
	return hours === 1 ? "1h ago" : `${hours}h ago`;
}

async function readJson<T>(path: string): Promise<T | undefined> {
	try {
		return JSON.parse(await readFile(path, "utf8")) as T;
	} catch {
		// Missing or corrupt files are treated as absent.
		return undefined;
	}
}
