# GLM-5.2 on Modular Cloud rejects pi extension tools

**Status:** open, upstream. Not caused by this package, and not fixable from it.

`z-ai/glm-5.2` returns HTTP 400 for any request whose tool definitions contain a
JSON-Schema `anyOf` branch that sets `description` alongside the base schema.
In practice that means: GLM-5.2 works with pi's built-in tools and breaks as
soon as a typical pi extension contributes a tool.

## The error

```
400: {"code":"400","message":"Tool-call grammar cannot be compiled by the
xgrammar backend: external/+http_archive+xgrammar/cpp/json_schema_converter.cc:4587:
anyOf branch and base schema both set \"description\"","param":"","type":"invalid_request_error"}
```

The failure is server-side, during grammar compilation, before inference. The
response body for a successful GLM-5.2 request reports
`"model": "nvidia/GLM-5.2-NVFP4"`, so the constrained-decoding path is
xgrammar over the NVFP4 build.

## What was tested

Verified on pi 0.84.1 against `https://api.modular.com/v1`.

| Request | Result |
|---|---|
| `z-ai/glm-5.2`, default tool set (extensions active) | **400** grammar error |
| `z-ai/glm-5.2`, `--no-tools` | OK |
| `z-ai/glm-5.2`, all 7 built-in tools (`-t read,write,edit,bash,find,grep,ls`) | OK |
| `z-ai/glm-5.2`, `-ne` (extension discovery off) | OK |
| `z-ai/glm-5.2`, each built-in tool alone | OK |
| `z-ai/glm-5.2`, `compat.supportsStrictMode: false`, tools on | **400** grammar error |
| `minimax/minimax-m3`, default tool set | OK |
| `moonshotai/kimi-k2.7-code`, default tool set | OK |

Two conclusions follow. The trigger is the *tool schema shape*, not the tool
count and not strict mode. And it is specific to GLM-5.2 — the other shared
models on the same endpoint accept the identical tool payload.

## Where the offending schema comes from

pi's built-in tools contain no `anyOf` at all (`dist/core/tools/*.js`). The
`anyOf` arrives from extension tools, because typebox `Type.Union(...)` compiles
to `anyOf`, and pi extensions are written against typebox.

Occurrences in the extensions installed on this machine:

| Package | Files mentioning `anyOf` | `Union` references |
|---|---|---|
| `pi-subagents` | 83 | 139 |
| `pi-mcp-adapter` | 4 | 1 |
| `pi-patty-bg-tasks` | 0 | 0 |
| `@trevonistrevon/pi-loop` | 0 | 0 |
| `@demigodmode/pi-web-agent` | 0 | 0 |

`pi-subagents` is the most likely source and is loaded in every session, which
is why GLM-5.2 is unusable as a default model rather than merely fragile.

## Why `supportsStrictMode: false` does not help

pi's `compat.supportsStrictMode` controls whether pi advertises strict
JSON-Schema function tools. Modular's backend compiles the tool schema into a
grammar either way, so the offending `anyOf` still reaches xgrammar. No pi-side
compat flag suppresses it, which is why this package ships no workaround for it.

## Workarounds

Ranked by how much capability they keep:

1. **Use a different model for tool work.** `minimax/minimax-m3` and
   `moonshotai/kimi-k2.7-code` are verified against the full tool set.
2. **Restrict GLM-5.2 to built-in tools:**
   `pi -t read,write,edit,bash,find,grep,ls --model modular/z-ai/glm-5.2`
3. **Run GLM-5.2 without tools** for pure reasoning or prose:
   `pi --no-tools --model modular/z-ai/glm-5.2`

## A real fix belongs upstream

Any one of these resolves it, in rough order of leverage:

- **Modular** — relax xgrammar's converter so an `anyOf` branch and its base
  schema may both carry `description`. `description` is annotation-only and has
  no bearing on the generated grammar, so rejecting it is over-strict.
- **Extension authors** — avoid emitting `description` on both a union branch
  and the enclosing schema.
- **pi** — strip annotation-only keywords such as `description` from `anyOf`
  branches when serializing tool schemas, which would fix every provider with a
  strict schema-to-grammar compiler at once.

## Open questions

- Does the same failure occur on Modular's dedicated (non-shared) GLM-5.2
  endpoints, or only the NVFP4 shared build?
- Which specific `pi-subagents` tool schema trips it? Not bisected — every
  built-in tool passes individually, and extension tools were only tested as a
  group.
