# pi-modular-cloud

Adds [Modular Cloud](https://console.modular.com)'s chat models to
[pi](https://pi.dev), discovered from Modular's own catalog instead of a
hand-maintained list.

```bash
pi install npm:pi-modular-cloud
export MODULAR_API_KEY=...   # or see Authentication below
pi
```

`/model` now lists every model Modular serves on its shared endpoints. When
Modular adds one, it shows up on its own — there is no list to edit.

## Why a plugin instead of `models.json`

Modular publishes its models in two places, and neither is sufficient alone:

- **`console.modular.com/api/v1/docs/models`** (public) has the metadata —
  display name, context window, modalities, function calling — but its
  `model_id` is the Hugging Face repo name, which is not always the inference
  id. GLM-5.2 is `zai-org/GLM-5.2` here and **404s** at the inference API,
  where it is `z-ai/glm-5.2`.
- **`api.modular.com/v1/models`** (authenticated) has the canonical ids and no
  metadata at all — and it includes image models that cannot serve chat
  completions, with nothing to distinguish them.

So this plugin uses the authenticated list to decide *which ids exist*, and the
console catalog to decide *which of those are chat models* and to describe them.
The two are joined on the lowercased last path segment, which matches across the
vendor-prefix mismatch.

Hand-writing `models.json` means guessing an id that has no public source of
truth. That is not a hypothetical: a wrong id fails silently until a request is
sent.

## Authentication

Resolved once at startup, in this order:

1. `MODULAR_API_KEY`
2. `MODULAR_API_KEY_COMMAND` — a shell command whose stdout is the key, e.g.
   `op read 'op://Private/Modular Console/api key'`
3. `~/.pi/agent/auth.json`, via `/login modular`

`MODULAR_API_KEY_COMMAND` exists because pi resolves `!command` API keys on
*every request*, and a secret-manager call is too slow and too interactive for
that. The command runs at most once per cache refresh.

## Startup cost

Nothing on a warm launch. Modular's raw responses are cached in
`~/.pi/agent/modular-cloud/cache.json` (mode `600`, it holds the resolved key)
with a 12-hour TTL. Inside the TTL there is no HTTPS request and no key command,
so a Touch-ID-guarded key never prompts on a normal start.

Fallbacks, in order: fresh cache → live fetch → stale cache → the catalog
snapshot bundled with the package. A launch is never blocked by an unreachable
endpoint. `--offline` and `PI_OFFLINE=1` skip the network and the key command
entirely.

The cache stores Modular's raw answers, never the described models, so metadata
this package decides — compat flags, cost, max tokens — is applied on every load
and upgrading the package takes effect immediately.

## `/modular-refresh`

Forces a refresh and reports what changed:

```
Modular Cloud: 5 models. Added z-ai/glm-5.2. Removed openai/gpt-oss-120b.
Modular Cloud: 5 models, no changes.
```

## Known issue: GLM-5.2 and extension tools

`z-ai/glm-5.2` returns HTTP 400 when tool definitions contain a JSON-Schema
`anyOf` branch that also sets `description` — which most pi extension tools do,
since typebox unions compile to `anyOf`. It works with pi's built-in tools and
with `--no-tools`. This is a Modular-side grammar-compiler restriction that no
pi compat flag works around.

See [docs/glm-5.2-tool-grammar.md](docs/glm-5.2-tool-grammar.md) for the full
reproduction, what was ruled out, and workarounds.

## Overriding what the plugin decides

`models.json` composes above extension-registered providers, so anything here
can be overridden without reintroducing hardcoded ids:

```json
{
	"providers": {
		"modular": {
			"modelOverrides": {
				"minimax/minimax-m3": { "maxTokens": 32768 }
			}
		}
	}
}
```

Modular publishes no pricing on either endpoint, so costs are reported as zero.
Set real rates the same way.

## Development

```bash
npm test                  # join, filtering, context parsing, and every user-facing string
npm run snapshot          # regenerate catalog.snapshot.json, then commit it
```

## License

MIT
