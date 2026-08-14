# pi-modular-cloud — agent notes

A pi package that registers Modular Cloud's chat models by querying Modular at
startup. See `README.md` for user-facing behavior.

## Non-obvious constraints

Break any of these and the plugin fails in ways tests will not catch:

- **The console endpoint serves valid JSON under HTTP 404.** Never guard
  `fetchConsoleEntries` with `response.ok` — it would disable the plugin
  permanently.
- **`model_id` from the console is not the inference id.** GLM-5.2 is
  `zai-org/GLM-5.2` there and `z-ai/glm-5.2` at the API. Ids must always come
  from the authenticated `/v1/models`; the console supplies metadata only.
- **The authenticated list contains non-chat models** with no marker
  (`black-forest-labs/FLUX.2-klein-4B`). An id only ships if it joins a console
  entry that is `shared_endpoint && live` and includes the `LLM` modality.
- **`compat` is per-model, not per-provider.** pi's `ProviderConfig` has no
  `compat` field — only `ProviderModelConfig` does.
- **Cache Modular's raw answers, never described models.** Otherwise compat
  flags freeze at fetch time and a package fix waits for cache expiry.
- **Never resolve the API key per request.** pi executes `!command` api keys on
  every request with no caching, so a `MODULAR_API_KEY_COMMAND` calling a secret
  manager would prompt constantly. Resolve once, hand pi a literal.
- **Do not fetch or run the key command when offline.** Honor both
  `PI_OFFLINE=1` and `--offline`.
- **Startup must never fail or hang on the network.** Every failure path falls
  through to stale cache, then the bundled snapshot.

## Layout

- `extensions/modular-cloud.ts` — the factory pi loads: resolve, register, refresh
- `src/catalog.ts` — fetching, the join, filtering, metadata (pure and tested)
- `src/resolve.ts` — key precedence chain and the TTL cache
- `src/messages.ts` — every user-facing string, so wording is reviewable and testable
- `catalog.snapshot.json` — offline fallback, regenerate with `npm run snapshot`

## Conventions

Tabs, double quotes, no build step — pi loads TypeScript through jiti. pi core
packages stay in `peerDependencies` at `"*"` and must never be bundled.

Tests run on Node's built-in runner with native TypeScript support: `npm test`.
When changing user-facing copy, update `test/messages.test.ts` in the same edit —
the strings are asserted verbatim on purpose.
