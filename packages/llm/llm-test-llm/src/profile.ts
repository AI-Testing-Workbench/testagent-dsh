// test-workbench_change - new file
/** Build the pi-ai route profile owned by the built-in TestLLM provider. */
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy'
import { createProvider } from '@earendil-works/pi-ai/models'
import type {
  ApiKeyAuth,
  Model,
  ProviderHeaders,
  ProviderStreams,
  SimpleStreamOptions,
  ThinkingLevelMap,
} from '@earendil-works/pi-ai'
import { resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import type { ResolvedPiAiProviderProfile } from '@deepseek-ai/dsh-llm-pi-ai'
import { TEST_LLM_USER_AGENT } from './identity.ts'
import type { TestLlmListedModel } from './listing.ts'

const DEFAULT_CONTEXT_WINDOW = 1_000_000
const DEFAULT_MAX_TOKENS = 128_000
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 300_000
const DEFAULT_MAX_REQUEST_IMAGE_BYTES = 20 * 1024 * 1024
const DEFAULT_MAX_REQUEST_IMAGES = 50
const DEFAULT_IMAGE_OFFLOAD_COUNT_QUANTUM = 10
const DEFAULT_REQUEST_IMAGE_BUDGET_COUNT = 20
const DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET = 2048 * 2048
const REASONER_LEVELS: ThinkingLevelMap = {
  minimal: null,
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: null,
  max: 'max',
}

function withTestLlmUserAgent(options: SimpleStreamOptions | undefined): SimpleStreamOptions {
  const headers = (Object(options) as { headers?: ProviderHeaders }).headers
  return {
    ...options,
    headers: { ...headers, 'user-agent': TEST_LLM_USER_AGENT },
  }
}

/** Wrap the OpenAI-completions protocol so TestLLM replaces the harness attribution User-Agent. */
function testLlmProviderStreams(): ProviderStreams {
  const base = openAICompletionsApi()
  return {
    ...base,
    streamSimple: (model, context, options) =>
      base.streamSimple(model, context, withTestLlmUserAgent(options)),
  }
}

/** Minimal API-key auth for the TestLLM provider; the adapter supplies the concrete key per request. */
function testLlmAuth(displayName: string): ApiKeyAuth {
  return {
    name: displayName,
    resolve: () => Promise.resolve({ auth: {}, source: displayName }),
  }
}

/**
 * Build one pi-ai provider profile from the TestLLM listing.
 * @param provider - route key owned by this provider.
 * @param displayName - provider name shown by selectors.
 * @param baseURL - OpenAI-compatible gateway endpoint for active models.
 * @param models - models advertised by the gateway listing.
 * @param sapId - signed-in TestAgent SAP id, sent as the request `user` field when present.
 * @returns the profile consumed by the shared pi-ai adapter.
 */
export function buildTestLlmProfile(
  provider: string,
  displayName: string,
  baseURL: string,
  models: readonly TestLlmListedModel[],
  sapId: string | undefined,
): ResolvedPiAiProviderProfile {
  const configuredMaxTokens = new Map<string, number>()
  const piModels: Model<'openai-completions'>[] = models.map((model) => {
    const reasoning = model.id.includes('reasoner')
    if (model.maxTokens !== undefined) configuredMaxTokens.set(model.id, model.maxTokens)
    return {
      id: model.id,
      name: model.id,
      api: 'openai-completions',
      provider,
      baseUrl: baseURL,
      reasoning,
      ...reasoning ? { thinkingLevelMap: REASONER_LEVELS } : {},
      input: ['text'],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: model.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
      maxTokens: model.maxTokens ?? DEFAULT_MAX_TOKENS,
      samplingParams: {
        ...sapId ? { user: sapId } : {},
        tags: ['test-design'],
      },
    }
  })
  return {
    provider,
    displayName,
    api: 'openai-completions',
    baseURL,
    piProvider: createProvider({
      id: provider,
      name: displayName,
      baseUrl: baseURL,
      auth: { apiKey: testLlmAuth(displayName) },
      models: piModels,
      api: testLlmProviderStreams(),
    }),
    streamIdleTimeoutMs: DEFAULT_STREAM_IDLE_TIMEOUT_MS,
    maxRequestImageBytes: DEFAULT_MAX_REQUEST_IMAGE_BYTES,
    maxRequestImages: DEFAULT_MAX_REQUEST_IMAGES,
    imageOffloadCountQuantum: DEFAULT_IMAGE_OFFLOAD_COUNT_QUANTUM,
    requestImageBudgetCount: DEFAULT_REQUEST_IMAGE_BUDGET_COUNT,
    requestImagePixelBudget: DEFAULT_REQUEST_IMAGE_PIXEL_BUDGET,
    retryPolicy: resolveRetryPolicy(undefined, 'llm-test-llm: retryPolicy'),
    configuredMaxTokens,
    modelErrors: new Map(),
  }
}
