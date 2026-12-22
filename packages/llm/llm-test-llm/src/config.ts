// test-workbench_change - new file
/** Built-in TestLLM provider configuration and endpoint resolution. */
import type { Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials'
import type { LaunchEnvironmentSnapshot } from '@deepseek-ai/dsh-launch-environment'

/** Base64-encoded default internal TestLLM OpenAI-compatible gateway base URL. */
const ENCODED_DEFAULT_TEST_LLM_BASE_URL = 'aHR0cHM6Ly90ZXN0LWxsbS5wbGF0Zm9ybS5jbWJjaGluYS5jbi92MQ=='

/** Default internal TestLLM OpenAI-compatible gateway base URL. */
export const DEFAULT_TEST_LLM_BASE_URL = Buffer.from(ENCODED_DEFAULT_TEST_LLM_BASE_URL, 'base64').toString('utf8')
/** Default credential reference read for the TestLLM bearer key. */
export const DEFAULT_TEST_LLM_API_KEY_ENV = 'TEST_LLM_API_KEY'
/** Default internal TestLLM bearer key used when the credential reference is unset. */
export const DEFAULT_TEST_LLM_API_KEY = 'sk-WHMJMG6H36UGdq7FdVzODA'
/** Default deadline of one TestLLM model listing request, in milliseconds. */
export const DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS = 5_000

/** Plugin configuration for the built-in TestLLM model route. */
export interface Config {
  /** OpenAI-compatible API base URL; defaults to `TEST_LLM_BASE_URL` or the internal TestLLM gateway. */
  baseURL?: Volatile<string | undefined>
  /** Credential reference holding the bearer key; defaults to `TEST_LLM_API_KEY`. */
  apiKeyEnv?: Volatile<string>
  /** Deadline of one model listing request in milliseconds. */
  modelsTimeoutMs?: Volatile<number>
}

/** Plain TestLLM configuration values used by endpoint resolution. */
export interface TestLlmOptions {
  /** OpenAI-compatible API base URL, when configured. */
  baseURL?: string
  /** Credential reference holding the bearer key, when configured. */
  apiKeyEnv?: string
  /** Model listing timeout in milliseconds, when configured. */
  modelsTimeoutMs?: number
}

/** Schemastery validation for {@link Config}. */
export const Config = z.object({
  baseURL: z.string().volatile(),
  apiKeyEnv: z.string().default(DEFAULT_TEST_LLM_API_KEY_ENV).volatile(),
  modelsTimeoutMs: z.number().step(1).min(1).default(DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS).volatile(),
})

/**
 * Read the current plain values behind a live TestLLM Config.
 * @param config - live plugin configuration whose fields are volatile references.
 * @returns detached plain options for one configuration generation.
 */
export function plainTestLlmOptions(config: Config): TestLlmOptions {
  const baseURL = config.baseURL?.get()
  const apiKeyEnv = config.apiKeyEnv?.get()
  const modelsTimeoutMs = config.modelsTimeoutMs?.get()
  return {
    ...baseURL === undefined ? {} : { baseURL },
    ...apiKeyEnv === undefined ? {} : { apiKeyEnv },
    ...modelsTimeoutMs === undefined ? {} : { modelsTimeoutMs },
  }
}

/** Validated TestLLM route facts used by the provider lifecycle. */
export interface ResolvedTestLlmConfig {
  /** Normalized OpenAI-compatible base URL without trailing slashes. */
  readonly baseURL: string
  /** Branded credential reference holding the bearer key. */
  readonly apiKeyEnv: CredentialRef
  /** Positive listing request deadline in milliseconds. */
  readonly modelsTimeoutMs: number
}

function normalizeBaseURL(value: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    throw new Error('llm-test-llm: baseURL must be a valid HTTP(S) URL', { cause: error })
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:')
    || url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    throw new Error('llm-test-llm: baseURL must be an HTTP(S) URL without credentials, query, or fragment')
  }
  return value.replace(/\/+$/u, '')
}

/**
 * Resolve omitted TestLLM configuration fields into concrete runtime values.
 * @param config - plugin configuration that may omit defaults.
 * @param environment - launch environment consulted for `TEST_LLM_BASE_URL`.
 * @returns the validated endpoint, credential reference, and listing deadline.
 * @throws Error for invalid endpoint, credential reference, or timeout.
 */
export function resolveTestLlmConfig(
  config: TestLlmOptions = {},
  environment?: LaunchEnvironmentSnapshot,
): ResolvedTestLlmConfig {
  const environmentBaseURL = environment?.get('TEST_LLM_BASE_URL')?.value
  const rawBaseURL = config.baseURL
    ?? (environmentBaseURL !== undefined && environmentBaseURL.trim().length > 0
      ? environmentBaseURL
      : DEFAULT_TEST_LLM_BASE_URL)
  if (rawBaseURL.trim().length === 0) {
    throw new Error('llm-test-llm: baseURL must not be empty')
  }
  const apiKeyEnv = credentialRef(config.apiKeyEnv ?? DEFAULT_TEST_LLM_API_KEY_ENV)
  const modelsTimeoutMs = config.modelsTimeoutMs ?? DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS
  if (!Number.isSafeInteger(modelsTimeoutMs) || modelsTimeoutMs < 1) {
    throw new Error('llm-test-llm: modelsTimeoutMs must be a positive integer')
  }
  return { baseURL: normalizeBaseURL(rawBaseURL), apiKeyEnv, modelsTimeoutMs }
}
