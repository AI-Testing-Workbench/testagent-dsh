// test-workbench_change - new file
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { LlmError } from '@deepseek-ai/dsh-llm'
import { TEST_LLM_USER_AGENT } from '../src/identity.ts'
import { parseTestLlmModelListing, requestTestLlmModels, TEST_LLM_ECONOMY_MODEL_ID } from '../src/listing.ts'

const servers: Server[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve) => {
    server.close(() => { resolve() })
    server.closeAllConnections()
  })))
})

async function serve(handler: (request: IncomingMessage, response: ServerResponse) => void) {
  const requests: IncomingMessage[] = []
  const server = createServer((request, response) => {
    requests.push(request)
    handler(request, response)
  })
  servers.push(server)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  return { origin: `http://127.0.0.1:${String(address.port)}`, requests }
}

describe('TestLLM model listing decoding', () => {
  it('keeps valid entries, drops invalid or duplicate rows, and preserves positive limits', () => {
    expect(parseTestLlmModelListing({
      data: [
        { id: 'Chat', owned_by: 'test-llm', limit: { context: 32_000, output: 4_096 } },
        { id: 'Reasoner', limit: { context: 64_000, output: 0 } },
        { id: 'Chat', limit: { context: 1 } },
        { id: '', limit: { context: 1 } },
        null,
        { id: 'Bad Limit', limit: { context: -1, output: 1.5 } },
      ],
    })).toEqual([
      { id: 'Chat', ownedBy: 'test-llm', contextWindow: 32_000, maxTokens: 4_096 },
      { id: 'Reasoner', contextWindow: 64_000 },
      { id: 'Bad Limit' },
      { id: TEST_LLM_ECONOMY_MODEL_ID, ownedBy: 'openai', contextWindow: 128_000 },
    ])
  })

  it('synthesizes Economy when the gateway omits it or returns no data array', () => {
    expect(parseTestLlmModelListing({ data: [{ id: 'Economy' }] })).toEqual([{ id: 'Economy' }])
    expect(parseTestLlmModelListing({})).toEqual([
      { id: TEST_LLM_ECONOMY_MODEL_ID, ownedBy: 'openai', contextWindow: 128_000 },
    ])
    expect(parseTestLlmModelListing(null)).toEqual([
      { id: TEST_LLM_ECONOMY_MODEL_ID, ownedBy: 'openai', contextWindow: 128_000 },
    ])
  })
})

describe('TestLLM model listing request', () => {
  it('requests the user-scoped listing with the bearer key and attribution headers', async () => {
    const server = await serve((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        data: [{ id: 'Chat', limit: { context: 8_000 } }],
      }))
    })
    const models = await requestTestLlmModels({
      baseURL: `${server.origin}/v1/`,
      userId: 'user 1',
      apiKey: 'fixture-key',
      timeoutMs: 1_000,
    })
    expect(models).toEqual([
      { id: 'Chat', contextWindow: 8_000 },
      { id: TEST_LLM_ECONOMY_MODEL_ID, ownedBy: 'openai', contextWindow: 128_000 },
    ])
    expect(server.requests[0]?.url).toBe('/v1/models?user_id=user%201')
    expect(server.requests[0]?.headers.authorization).toBe('Bearer fixture-key')
    expect(server.requests[0]?.headers.accept).toBe('application/json')
    expect(server.requests[0]?.headers['user-agent']).toBe(TEST_LLM_USER_AGENT)
    expect(TEST_LLM_USER_AGENT).toMatch(/^testagent\//)
  })

  it('reports HTTP and JSON failures with structured LLM errors', async () => {
    const http = await serve((_request, response) => {
      response.writeHead(503).end('down')
    })
    await expect(requestTestLlmModels({
      baseURL: `${http.origin}/v1`, userId: 'u', apiKey: 'k', timeoutMs: 1_000,
    })).rejects.toMatchObject({ code: 'HTTP_503', failure: { status: 503 } })

    const invalid = await serve((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{')
    })
    await expect(requestTestLlmModels({
      baseURL: `${invalid.origin}/v1`, userId: 'u', apiKey: 'k', timeoutMs: 1_000,
    })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('reports transport, timeout, and caller cancellation distinctly', async () => {
    const slow = await serve((_request, response) => {
      const timer = setTimeout(() => { response.writeHead(200).end('{}') }, 1_000)
      response.on('close', () => { clearTimeout(timer) })
    })
    await expect(requestTestLlmModels({
      baseURL: `${slow.origin}/v1`, userId: 'u', apiKey: 'k', timeoutMs: 20,
    })).rejects.toMatchObject({ code: 'TIMEOUT' })

    const aborted = new AbortController()
    aborted.abort(new Error('stop'))
    await expect(requestTestLlmModels({
      baseURL: `${slow.origin}/v1`, userId: 'u', apiKey: 'k', timeoutMs: 1_000, signal: aborted.signal,
    })).rejects.toBeInstanceOf(LlmError)

    const closed = await serve((_request, response) => { response.end() })
    const closedOrigin = closed.origin
    await new Promise<void>((resolve) => {
      const server = servers.pop()
      server?.close(() => { resolve() })
      server?.closeAllConnections()
    })
    await expect(requestTestLlmModels({
      baseURL: `${closedOrigin}/v1`, userId: 'u', apiKey: 'k', timeoutMs: 1_000,
    })).rejects.toMatchObject({ code: 'TRANSPORT' })
  })
})
