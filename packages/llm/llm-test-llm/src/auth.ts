// test-workbench_change - new file
/** Inert pi-ai auth seams for the TestLLM route, whose credential arrives per request. */
import type { PiAiAdapterOptions } from '@deepseek-ai/dsh-llm-pi-ai'

/**
 * Build the empty credential store and ambient-auth context required by PiAiAdapter.
 * @returns auth seams that hold no pi-ai credentials; the adapter supplies the TestLLM key explicitly.
 */
export function createTestLlmAuth(): PiAiAdapterOptions['auth'] {
  return {
    credentials: {
      read: () => Promise.resolve(undefined),
      list: () => Promise.resolve([]),
      modify: () => Promise.reject(new Error('llm-test-llm: this route stores no pi-ai credentials')),
      delete: () => Promise.resolve(),
    },
    authContext: {
      env: () => Promise.resolve(undefined),
      fileExists: () => Promise.resolve(false),
    },
  }
}
