// test-workbench_change - new file
/**
 * Built-in TestLLM provider for the enterprise TestAgent user. Signing in via
 * shared `external-user.json` makes the TestLLM `/models` catalog available;
 * model requests use the OpenAI-compatible gateway through the shared pi-ai
 * adapter.
 * @module @deepseek-ai/dsh-llm-test-llm
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import { resolveCredentialRef } from '@deepseek-ai/dsh-credentials'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import type {} from '@deepseek-ai/dsh-testagent-user'
import { TestLlmAdapter } from './adapter.ts'
import { createTestLlmAuth } from './auth.ts'
import { buildTestLlmProfile } from './profile.ts'
import {
  Config,
  DEFAULT_TEST_LLM_API_KEY,
  DEFAULT_TEST_LLM_API_KEY_ENV,
  DEFAULT_TEST_LLM_BASE_URL,
  plainTestLlmOptions,
  resolveTestLlmConfig,
} from './config.ts'
import { requestTestLlmModels } from './listing.ts'

export {
  Config,
  DEFAULT_TEST_LLM_API_KEY,
  DEFAULT_TEST_LLM_API_KEY_ENV,
  DEFAULT_TEST_LLM_BASE_URL,
  DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS,
  plainTestLlmOptions,
  resolveTestLlmConfig,
  type ResolvedTestLlmConfig,
  type TestLlmOptions,
} from './config.ts'
export { parseTestLlmModelListing, requestTestLlmModels, TEST_LLM_ECONOMY_MODEL_ID } from './listing.ts'
export type { TestLlmListedModel } from './listing.ts'

export const name = 'llm-test-llm'
export const inject = ['llm', 'testAgentUser']

/** Registered provider route id. */
export const PROVIDER = 'test-llm'
/** Provider name shown by model selectors. */
export const DISPLAY_NAME = 'TestLLM'

const LOG_TAG = '[llm-test-llm]'

/** Resolve the bearer key from the credential seam, the launch environment, or the built-in internal default. */
async function resolveApiKey(ctx: Context, ref: CredentialRef): Promise<string> {
  const resolved = await resolveCredentialRef(ctx, ref)
  if (resolved !== undefined) return resolved
  if (ref === DEFAULT_TEST_LLM_API_KEY_ENV) return DEFAULT_TEST_LLM_API_KEY
  throw new LlmError(`llm-test-llm: no credential for ${ref}`, 'MISSING_CREDENTIAL')
}

/**
 * Register the TestLLM provider route and refresh its catalog whenever the
 * enterprise TestAgent user resolves, changes, or signs out.
 * @param ctx - plugin context providing `llm` and `testAgentUser`.
 * @param config - endpoint, credential reference, and listing deadline.
 */
export function apply(ctx: Context, config: Config = {}): void {
  const environment = launchEnvironmentOf(ctx)
  const options = (): ReturnType<typeof resolveTestLlmConfig> => resolveTestLlmConfig(plainTestLlmOptions(config), environment)
  options()
  const adapter = new TestLlmAdapter(PROVIDER, DISPLAY_NAME, createTestLlmAuth())
  ctx.llm.registerAdapter([PROVIDER], adapter)
  ctx.llm.registerConfigurableProviders([{
    provider: PROVIDER,
    displayName: DISPLAY_NAME,
    settingsNs: ctx.fiber.entry?.options.id ?? name,
    settingsPath: [],
  }])

  let closed = false
  let generation = 0
  let queue: Promise<void> = Promise.resolve()
  let lastFingerprint: string | undefined
  const lifetime = new AbortController()
  const stale = (revision: number): boolean => closed || revision !== generation
  const clearCatalog = (): void => {
    if (!adapter.clear()) return
    lastFingerprint = undefined
    ctx.emit('llm/models-updated', PROVIDER)
  }

  const refreshOnce = async (revision: number): Promise<void> => {
    if (stale(revision)) return
    let baseURL = DEFAULT_TEST_LLM_BASE_URL
    try {
      const resolved = options()
      baseURL = resolved.baseURL
      const user = ctx.testAgentUser.get()
      if (user?.userId === undefined) {
        clearCatalog()
        return
      }
      const userId = user.userId
      const apiKey = await resolveApiKey(ctx, resolved.apiKeyEnv)
      const models = await requestTestLlmModels({
        baseURL: resolved.baseURL,
        userId,
        apiKey,
        timeoutMs: resolved.modelsTimeoutMs,
        signal: lifetime.signal,
      })
      if (stale(revision)) return
      const profile = buildTestLlmProfile(PROVIDER, DISPLAY_NAME, resolved.baseURL, models, user.sapId)
      const fingerprint = JSON.stringify([resolved.baseURL, apiKey, user.sapId, models])
      if (fingerprint === lastFingerprint) return
      adapter.install(profile, apiKey)
      lastFingerprint = fingerprint
      ctx.emit('llm/models-updated', PROVIDER)
    } catch (error) {
      if (stale(revision) || lifetime.signal.aborted) return
      console.warn(
        LOG_TAG,
        `could not load TestLLM models from ${baseURL} (${String(error)}); keeping the previous catalog`,
      )
    }
  }

  const enqueue = (): void => {
    const revision = ++generation
    queue = queue.then(() => refreshOnce(revision))
  }

  ctx.effect(function* () {
    yield async () => {
      closed = true
      generation += 1
      lifetime.abort()
      await queue
    }
  }, 'llm-test-llm: lifetime')

  ctx.on('loader/volatile-update', () => { enqueue() })
  ctx.on('testAgentUser/changed', (user) => {
    if (user?.userId === undefined) {
      generation += 1
      clearCatalog()
      return
    }
    enqueue()
  })
  enqueue()
}
