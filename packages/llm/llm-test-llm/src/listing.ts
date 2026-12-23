// test-workbench_change - new file
/** TestLLM `/models` listing: authenticated request and entry decoding. */
import { attributionHeaders, LlmError } from '@deepseek-ai/dsh-llm'
import { TEST_LLM_USER_AGENT } from './identity.ts'

/** One model advertised by the TestLLM gateway. */
export interface TestLlmListedModel {
  /** Wire model id sent to the provider. */
  readonly id: string
  /** Gateway-reported owner, when present. */
  readonly ownedBy?: string
  /** Combined request and response context, when the gateway declares a positive value. */
  readonly contextWindow?: number
  /** Output limit, when the gateway declares a positive value. */
  readonly maxTokens?: number
}

/** Model id the TestLLM gateway always offers for small auxiliary requests. */
export const TEST_LLM_ECONOMY_MODEL_ID = 'Economy'
/** Context capacity assigned to the synthesized Economy model. */
const ECONOMY_CONTEXT_WINDOW = 128_000

function fieldsOf(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Readonly<Record<string, unknown>>
    : undefined
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined
}

/**
 * Decode one TestLLM `/models` response body and ensure the Economy model exists.
 * @param body - parsed JSON response.
 * @returns listed models in response order, with Economy appended when absent.
 */
export function parseTestLlmModelListing(body: unknown): TestLlmListedModel[] {
  const data = fieldsOf(body)?.data
  const rows: readonly unknown[] = Array.isArray(data) ? data : []
  const seen = new Set<string>()
  const models: TestLlmListedModel[] = []
  for (const row of rows) {
    const entry = fieldsOf(row)
    const id = entry?.id
    if (entry === undefined || typeof id !== 'string' || id.length === 0 || seen.has(id)) continue
    seen.add(id)
    const limit = fieldsOf(entry.limit)
    const contextWindow = positiveInteger(limit?.context)
    const maxTokens = positiveInteger(limit?.output)
    const ownedBy = typeof entry.owned_by === 'string' && entry.owned_by.length > 0 ? entry.owned_by : undefined
    models.push({
      id,
      ...ownedBy === undefined ? {} : { ownedBy },
      ...contextWindow === undefined ? {} : { contextWindow },
      ...maxTokens === undefined ? {} : { maxTokens },
    })
  }
  if (!seen.has(TEST_LLM_ECONOMY_MODEL_ID)) {
    models.push({ id: TEST_LLM_ECONOMY_MODEL_ID, ownedBy: 'openai', contextWindow: ECONOMY_CONTEXT_WINDOW })
  }
  return models
}

/**
 * Request the TestLLM model listing for one enterprise user.
 * @param options - gateway, user, credential, deadline, and cancellation facts.
 * @returns advertised models, including the synthesized Economy entry.
 * @throws LlmError `TIMEOUT`, `ABORTED`, `TRANSPORT`, `HTTP_<status>`, or `INVALID_RESPONSE` on failure.
 */
export async function requestTestLlmModels(options: {
  readonly baseURL: string
  readonly userId: string
  readonly apiKey: string
  readonly timeoutMs: number
  readonly signal?: AbortSignal
}): Promise<TestLlmListedModel[]> {
  const url = `${options.baseURL.replace(/\/+$/u, '')}/models?user_id=${encodeURIComponent(options.userId)}`
  const timeout = AbortSignal.timeout(options.timeoutMs)
  const signal = options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout])
  let response: Response
  let text: string
  try {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      signal,
      headers: {
        ...attributionHeaders(),
        accept: 'application/json',
        authorization: `Bearer ${options.apiKey}`,
        'user-agent': TEST_LLM_USER_AGENT,
      },
    })
    text = await response.text()
  } catch (error) {
    if (options.signal?.aborted === true) {
      throw new LlmError(`TestLLM model listing request to ${url} was aborted`, 'ABORTED', { cause: error })
    }
    if (timeout.aborted) {
      throw new LlmError(
        `TestLLM model listing request to ${url} timed out after ${String(options.timeoutMs)} ms`,
        'TIMEOUT',
        { cause: error },
      )
    }
    throw new LlmError(`could not reach ${url}`, 'TRANSPORT', { cause: error })
  }
  if (!response.ok) {
    throw new LlmError(
      `${url} answered HTTP ${response.status}`,
      `HTTP_${response.status}`,
      { status: response.status },
    )
  }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch (error) {
    throw new LlmError(`${url} did not answer with JSON`, 'INVALID_RESPONSE', { cause: error })
  }
  return parseTestLlmModelListing(body)
}
