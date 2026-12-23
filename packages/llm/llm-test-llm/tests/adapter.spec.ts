// test-workbench_change - new file
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { BlockAssembler } from '@deepseek-ai/dsh-llm'
import { TestLlmAdapter } from '../src/adapter.ts'
import { createTestLlmAuth } from '../src/auth.ts'
import { TEST_LLM_USER_AGENT } from '../src/identity.ts'
import { buildTestLlmProfile } from '../src/profile.ts'

const servers: Server[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve) => {
    server.close(() => { resolve() })
    server.closeAllConnections()
  })))
})

const PROVIDER = 'test-llm'
const TEXT_EVENTS = [
  '{"choices":[{"delta":{"role":"assistant","content":""},"index":0,"finish_reason":null}]}',
  '{"choices":[{"delta":{"content":"hello"},"index":0,"finish_reason":null}]}',
  '{"choices":[{"delta":{},"index":0,"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":1}}',
  '[DONE]',
]

function adapterOf(): TestLlmAdapter {
  return new TestLlmAdapter(PROVIDER, 'TestLLM', createTestLlmAuth())
}

async function streamText(adapter: TestLlmAdapter): Promise<BlockAssembler> {
  const assembler = new BlockAssembler()
  for await (const chunk of adapter.stream({
    provider: PROVIDER,
    model: 'm',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
  })) assembler.push(chunk)
  return assembler
}

describe('TestLlmAdapter', () => {
  it('reports an empty catalog and rejects calls without a signed-in user', async () => {
    const adapter = adapterOf()
    expect(adapter.providerInfo('ignored')).toEqual({ id: PROVIDER, name: 'TestLLM' })
    expect(adapter.hasModels()).toBe(false)
    expect(adapter.clear()).toBe(false)
    expect(await adapter.listModels(PROVIDER)).toEqual([])
    expect(await adapter.resolveModel(PROVIDER, 'm')).toEqual({
      provider: PROVIDER, id: 'm', name: 'm', inputModalities: ['text'],
    })
    await expect(adapter.prepareCall(PROVIDER, 'm')).rejects.toMatchObject({ code: 'MISSING_CREDENTIAL' })
    const iterator = adapter.stream({ provider: PROVIDER, model: 'm', messages: [] })[Symbol.asyncIterator]()
    await expect(iterator.next()).rejects.toMatchObject({ code: 'MISSING_CREDENTIAL' })
  })

  it('streams through the installed OpenAI-compatible profile and clears it again', async () => {
    const requests: Array<{
      url: string | undefined
      authorization: string | undefined
      userAgent: string | undefined
      body: unknown
    }> = []
    const server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => { chunks.push(chunk) })
      request.on('end', () => {
        requests.push({
          url: request.url,
          authorization: request.headers.authorization,
          userAgent: request.headers['user-agent'],
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
        })
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        for (const event of TEXT_EVENTS) response.write(`data: ${event}\n\n`)
        response.end()
      })
    })
    servers.push(server)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('no port')
    const baseURL = `http://127.0.0.1:${String(address.port)}/v1`
    const profile = buildTestLlmProfile(PROVIDER, 'TestLLM', baseURL, [{ id: 'm', contextWindow: 8_000 }], undefined)
    const adapter = adapterOf()
    adapter.install(profile, 'secret-key')
    expect(adapter.hasModels()).toBe(true)
    expect(await adapter.listModels(PROVIDER)).toEqual([
      { provider: PROVIDER, id: 'm', name: 'm', inputModalities: ['text'] },
    ])
    expect(await adapter.resolveModel(PROVIDER, 'm')).toMatchObject({
      provider: PROVIDER, id: 'm', name: 'm', context: { contextWindow: 8_000 },
    })
    const assembler = await streamText(adapter)
    expect(assembler.finish).toEqual({ kind: 'stop' })
    expect(assembler.blocks()).toEqual([{ type: 'text', text: 'hello' }])
    const tagged = adapterOf()
    tagged.install(buildTestLlmProfile(PROVIDER, 'TestLLM', baseURL, [{ id: 'm', contextWindow: 8_000 }], 'SAP-123'), 'secret-key')
    const taggedAssembler = await streamText(tagged)
    expect(taggedAssembler.blocks()).toEqual([{ type: 'text', text: 'hello' }])
    expect(requests).toHaveLength(2)
    expect(requests[0]).toMatchObject({
      url: '/v1/chat/completions',
      authorization: 'Bearer secret-key',
      userAgent: TEST_LLM_USER_AGENT,
      body: { model: 'm', stream: true, tags: ['test-design'] },
    })
    expect(requests[1]?.userAgent).toBe(TEST_LLM_USER_AGENT)
    expect(requests[0]?.body).not.toHaveProperty('user')
    expect(requests[1]?.body).toMatchObject({
      model: 'm', stream: true, user: 'SAP-123', tags: ['test-design'],
    })
    expect(adapter.clear()).toBe(true)
    expect(adapter.hasModels()).toBe(false)
  })

  it('provides inert pi-ai auth seams for the explicit request key', async () => {
    const auth = createTestLlmAuth()
    expect(await auth.credentials.read('test-llm')).toBeUndefined()
    expect(await auth.credentials.list()).toEqual([])
    await expect(auth.credentials.modify('test-llm', async () => undefined)).rejects.toThrow('stores no pi-ai credentials')
    await auth.credentials.delete('test-llm')
    expect(await auth.authContext.env('TEST_LLM_API_KEY')).toBeUndefined()
    expect(await auth.authContext.fileExists('/nonexistent')).toBe(false)
  })
})
