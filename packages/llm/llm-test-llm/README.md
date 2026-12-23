---
description: "Built-in TestLLM provider backed by the enterprise TestAgent user."
kind: "package-reference"
---

# @deepseek-ai/dsh-llm-test-llm

English | [中文](README.zh.md)

## Summary

Register the built-in `test-llm` provider for the enterprise TestAgent user. Once [`ctx.testAgentUser`](../../account/testagent-user/README.md) resolves the user from shared `external-user.json` or the launch environment, this plugin requests the user's TestLLM `/models` catalog and serves OpenAI-compatible model calls through the shared pi-ai adapter. User changes and sign-out refresh or clear the available models, and the provider appears in the Models page and model selector like the DeepSeek account route.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The `dsh-base` bundle mounts this plugin. It injects `ctx.testAgentUser`, so when that service resolves a user, the plugin fetches `GET {baseURL}/models?user_id={userId}` with the configured bearer key and registers the returned models under `test-llm`. The response always includes an `Economy` model when the gateway omits it. Without a signed-in user the route advertises no models and model requests fail with `MISSING_CREDENTIAL`. Each chat completion request adds `user: <sapId>` when the signed-in user has a SAP id and `tags: ["test-design"]`, matching the Kilo TestLLM request metadata. Model listing and chat requests identify with `User-Agent: testagent/<version>` instead of the harness product token. <!-- test-workbench_change -->

The listing request and model calls send the internal TestLLM gateway bearer key. `baseURL` defaults to `TEST_LLM_BASE_URL` from the launch environment, then the internal gateway; `apiKeyEnv` defaults to `TEST_LLM_API_KEY`, whose unset value falls back to the built-in internal key. The model listing uses the credential seam and launch environment and never writes to either.

```yaml
- id: llm-test-llm
  name: '@deepseek-ai/dsh-llm-test-llm'
  config:
    baseURL: http://llm.example.test/v1
    apiKeyEnv: TEST_LLM_API_KEY
    modelsTimeoutMs: 5000
```

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `TEST_LLM_BASE_URL` or the internal TestLLM gateway | OpenAI-compatible API base URL. |
| `apiKeyEnv` | `TEST_LLM_API_KEY` | Credential reference read for the bearer key. |
| `modelsTimeoutMs` | `5,000` | Deadline of one listing request in milliseconds. |

Changing the TestAgent user re-fetches the catalog for the new `user_id`; removing the user clears the catalog and publishes `llm/models-updated`. A failed fetch keeps the previous catalog and writes a `[llm-test-llm]` warning to stderr. The Models page treats `test-llm` as a signed-in provider row without a page editor.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design philosophy

- **User-driven availability.** The provider route is always registered, while its advertised models come only from the signed-in TestAgent user's listing; this mirrors the `deepseek-account` route's visibility and refresh behavior.
- **Reuse the shared adapter.** `TestLlmAdapter` wraps `PiAiAdapter` from `dsh-llm-pi-ai`, so OpenAI-compatible streaming, tool calls, replay, and request attribution come from the same implementation as configured pi-ai routes.
- **Model requests wait for the user's catalog.** The adapter resolves its key as an explicit per-call override, and the listing key never enters model input or Session events.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry, user-change subscription, catalog refresh, and profile construction |
| [`src/adapter.ts`](src/adapter.ts) | `TestLlmAdapter` wrapping `PiAiAdapter` with signed-in catalog gating |
| [`src/listing.ts`](src/listing.ts) | `/models?user_id=` request and response decoding with the Economy fallback |
| [`src/config.ts`](src/config.ts) | Configuration schema and endpoint, credential-reference, and timeout resolution |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

[LLM streaming](../../../docs/subsystems/llm-streaming.md) · [TestAgent user](../../account/testagent-user/README.md) · [pi-ai provider](../llm-pi-ai/README.md)

<a id="model-experience"></a>
## Model Experience

### Authenticated model requests

#### What the model sees

Requests on `test-llm` add no model-visible text from this plugin; the shared pi-ai adapter serializes the request into the OpenAI Chat Completions protocol.

#### Token effect

Authentication, user lookup, and the listing add no input tokens. The resolved catalog sets each listed model's context window and, when the gateway declares one, its output limit.

#### KV Cache effect

User identity, the bearer key, and catalog availability do not enter model input; the shared OpenAI-compatible transport owns request-prefix serialization.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Models refresh on user changes only** — a catalog change on the gateway while the same TestAgent user stays signed in is not re-fetched until the user file or environment changes.
- **Reasoning needs a model id marker** — models whose id contains `reasoner` advertise reasoning levels; other listed models are treated as non-reasoning.
- **Text-only capability** — listed models advertise text input only.
- **Built-in key fallback** — when `TEST_LLM_API_KEY` is unset, requests use the plugin's internal fallback key.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
