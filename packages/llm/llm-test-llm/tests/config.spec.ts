// test-workbench_change - new file
import { describe, expect, it } from 'vitest'
import { createLaunchEnvironmentSnapshot } from '@deepseek-ai/dsh-launch-environment'
import {
  Config,
  DEFAULT_TEST_LLM_API_KEY_ENV,
  DEFAULT_TEST_LLM_BASE_URL,
  DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS,
  plainTestLlmOptions,
  resolveTestLlmConfig,
} from '../src/config.ts'

describe('TestLLM configuration', () => {
  it('resolves the default endpoint, credential reference, and listing deadline', () => {
    expect(DEFAULT_TEST_LLM_BASE_URL).toMatch(/^http:\/\//)
    expect(resolveTestLlmConfig()).toEqual({
      baseURL: DEFAULT_TEST_LLM_BASE_URL,
      apiKeyEnv: DEFAULT_TEST_LLM_API_KEY_ENV,
      modelsTimeoutMs: DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS,
    })
    const parsed = Config({})
    expect(parsed.apiKeyEnv?.get()).toBe(DEFAULT_TEST_LLM_API_KEY_ENV)
    expect(parsed.modelsTimeoutMs?.get()).toBe(DEFAULT_TEST_LLM_MODELS_TIMEOUT_MS)
    expect(parsed.baseURL?.get()).toBeUndefined()
  })

  it('unwraps live volatile config fields into plain options', () => {
    expect(plainTestLlmOptions({})).toEqual({})
    expect(plainTestLlmOptions(Config({
      baseURL: 'https://live.example/v1',
      apiKeyEnv: 'CUSTOM_TEST_LLM_KEY',
      modelsTimeoutMs: 42,
    }))).toEqual({
      baseURL: 'https://live.example/v1',
      apiKeyEnv: 'CUSTOM_TEST_LLM_KEY',
      modelsTimeoutMs: 42,
    })
  })

  it('reads the endpoint from the launch environment and prefers explicit configuration', () => {
    const environment = createLaunchEnvironmentSnapshot([{
      source: 'process',
      values: { TEST_LLM_BASE_URL: 'https://env.example/v1/' },
    }])
    expect(resolveTestLlmConfig({}, environment).baseURL).toBe('https://env.example/v1')
    expect(resolveTestLlmConfig({ baseURL: 'https://config.example/v1/' }, environment).baseURL)
      .toBe('https://config.example/v1')
  })

  it('ignores an empty environment endpoint and resolves explicit options', () => {
    const environment = createLaunchEnvironmentSnapshot([{ source: 'process', values: { TEST_LLM_BASE_URL: ' ' } }])
    expect(resolveTestLlmConfig({}, environment).baseURL).toBe(DEFAULT_TEST_LLM_BASE_URL)
    expect(resolveTestLlmConfig({ apiKeyEnv: 'CUSTOM_TEST_LLM_KEY', modelsTimeoutMs: 42 })).toMatchObject({
      apiKeyEnv: 'CUSTOM_TEST_LLM_KEY',
      modelsTimeoutMs: 42,
    })
  })

  it.each([
    [{ baseURL: 'not a url' }, /baseURL must be a valid HTTP\(S\) URL/],
    [{ baseURL: '' }, /baseURL must not be empty/],
    [{ baseURL: 'ftp://example.test/v1' }, /baseURL must be an HTTP\(S\) URL/],
    [{ baseURL: 'https://user:pass@example.test/v1' }, /without credentials, query, or fragment/],
    [{ baseURL: 'https://example.test/v1?x=1' }, /without credentials, query, or fragment/],
    [{ apiKeyEnv: 'bad-ref' }, /must match/],
    [{ modelsTimeoutMs: 0 }, /modelsTimeoutMs must be a positive integer/],
    [{ modelsTimeoutMs: 1.5 }, /modelsTimeoutMs must be a positive integer/],
  ])('rejects invalid configuration %j', (config, message) => {
    expect(() => resolveTestLlmConfig(config)).toThrow(message)
  })
})
