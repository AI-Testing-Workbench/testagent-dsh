// test-workbench_change - new file
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { mkdtemp, rm, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { BlockAssembler, LlmRuntime } from '@deepseek-ai/dsh-llm'
import TestAgentUserService, {
  TEST_AGENT_USER_ENV_KEYS,
  writeExternalUserFile,
} from '@deepseek-ai/dsh-testagent-user'
import * as TestLlm from '../src/index.ts'
import { DEFAULT_TEST_LLM_API_KEY, DISPLAY_NAME, PROVIDER } from '../src/index.ts'

const TEXT_EVENTS = [
  '{"choices":[{"delta":{"role":"assistant","content":""},"index":0,"finish_reason":null}]}',
  '{"choices":[{"delta":{"content":"hello"},"index":0,"finish_reason":null}]}',
  '{"choices":[{"delta":{},"index":0,"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":1}}',
  '[DONE]',
]

const contexts: Context[] = []
const dirs: string[] = []
const servers: Server[] = []

beforeEach(() => {
  for (const key of TEST_AGENT_USER_ENV_KEYS) vi.stubEnv(key, '')
  vi.stubEnv('TEST_LLM_BASE_URL', '')
  vi.stubEnv('TEST_LLM_API_KEY', 'fixture-test-llm-key')
})

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve) => {
    server.close(() => { resolve() })
    server.closeAllConnections()
  })))
  while (dirs.length > 0) await rm(dirs.pop()!, { recursive: true, force: true })
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

interface TestServer {
  readonly origin: string
  readonly listingRequests: Array<{ url: string; authorization: string | undefined }>
  readonly chatRequests: Array<{ path: string | undefined; authorization: string | undefined; body: unknown }>
  setListing(reply: (userId: string, response: ServerResponse) => void): void
}

async function server(): Promise<TestServer> {
  const listingRequests: TestServer['listingRequests'] = []
  const chatRequests: TestServer['chatRequests'] = []
  let listingReply: (userId: string, response: ServerResponse) => void = (userId, response) => {
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: [{ id: `model-${userId}`, limit: { context: 16_000 } }],
    }))
  }
  const instance = createServer((request: IncomingMessage, response: ServerResponse) => {
    if (request.method === 'GET' && request.url !== undefined && request.url.startsWith('/v1/models')) {
      const url = new URL(request.url, 'http://127.0.0.1')
      listingRequests.push({ url: `${url.pathname}${url.search}`, authorization: request.headers.authorization })
      listingReply(url.searchParams.get('user_id') ?? '', response)
      return
    }
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => { chunks.push(chunk) })
      request.on('end', () => {
        chatRequests.push({
          path: request.url,
          authorization: request.headers.authorization,
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
        })
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        for (const event of TEXT_EVENTS) response.write(`data: ${event}\n\n`)
        response.end()
      })
      return
    }
    response.writeHead(500).end('unexpected request')
  })
  servers.push(instance)
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve))
  const address = instance.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  return {
    origin: `http://127.0.0.1:${String(address.port)}`,
    listingRequests,
    chatRequests,
    setListing: (reply) => { listingReply = reply },
  }
}

async function boot(options: {
  origin: string
  user?: Record<string, string>
  apiKeyEnv?: string
}): Promise<{ ctx: Context; file: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-llm-test-llm-'))
  dirs.push(dir)
  const file = join(dir, 'external-user.json')
  if (options.user !== undefined) await writeExternalUserFile(file, options.user)
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(TestAgentUserService, {
    userFile: file,
    watch: false,
    autoLogin: false,
    requireLogin: false,
  })
  await ctx.plugin(TestLlm, {
    baseURL: `${options.origin}/v1`,
    ...(options.apiKeyEnv === undefined ? {} : { apiKeyEnv: options.apiKeyEnv }),
  })
  return { ctx, file }
}

const storedUser = (userId: string) => ({
  userId,
  employeeId: userId,
  userName: `User ${userId}`,
  sapId: 'SAP-1',
  token: 'user-token',
})

async function waitForModels(ctx: Context, ids: readonly string[]): Promise<void> {
  await vi.waitFor(async () => {
    expect((await ctx.llm.listModels(PROVIDER)).map(model => model.id)).toEqual(ids)
  }, { timeout: 3_000, interval: 10 })
}

describe('TestLLM provider lifecycle', () => {
  it('exposes the user-scoped model catalog and routes OpenAI-compatible requests', async () => {
    const api = await server()
    const { ctx } = await boot({ origin: api.origin, user: storedUser('U1') })
    await waitForModels(ctx, ['model-U1', 'Economy'])

    expect(ctx.llm.listProviders()).toContainEqual({ id: PROVIDER, name: DISPLAY_NAME })
    expect(ctx.llm.listConfigurableProviders()).toContainEqual({
      provider: PROVIDER,
      displayName: DISPLAY_NAME,
      settingsNs: 'llm-test-llm',
      settingsPath: [],
    })
    const models = await ctx.llm.listModels(PROVIDER)
    expect(models).toEqual([
      { provider: PROVIDER, id: 'model-U1', name: 'model-U1', inputModalities: ['text'] },
      { provider: PROVIDER, id: 'Economy', name: 'Economy', inputModalities: ['text'] },
    ])
    await expect(ctx.llm.resolveModelInfo(PROVIDER, 'model-U1')).resolves.toMatchObject({
      provider: PROVIDER, id: 'model-U1', name: 'model-U1', context: { contextWindow: 16_000 },
      inputModalities: ['text'],
    })
    expect(api.listingRequests).toEqual([{ url: '/v1/models?user_id=U1', authorization: 'Bearer fixture-test-llm-key' }])

    const assembler = new BlockAssembler()
    for await (const chunk of ctx.llm.stream({
      provider: PROVIDER,
      model: 'model-U1',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
    })) assembler.push(chunk)
    expect(assembler.finish).toEqual({ kind: 'stop' })
    expect(assembler.blocks()).toEqual([{ type: 'text', text: 'hello' }])
    expect(api.chatRequests).toHaveLength(1)
    expect(api.chatRequests[0]).toMatchObject({
      path: '/v1/chat/completions',
      authorization: 'Bearer fixture-test-llm-key',
    })
    expect(api.chatRequests[0]?.body).toMatchObject({
      model: 'model-U1',
      stream: true,
      user: 'SAP-1',
      tags: ['test-design'],
    })
  })

  it('advertises reasoning for reasoner model ids and accepts models without limits', async () => {
    const api = await server()
    api.setListing((_userId, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        data: [{ id: 'test-reasoner', limit: { context: 32_000, output: 2_000 } }, { id: 'plain' }],
      }))
    })
    const { ctx } = await boot({ origin: api.origin, user: storedUser('U1') })
    await waitForModels(ctx, ['test-reasoner', 'plain', 'Economy'])
    await expect(ctx.llm.resolveModelInfo(PROVIDER, 'test-reasoner')).resolves.toMatchObject({
      context: { contextWindow: 32_000 },
      defaultMaxTokens: 2_000,
      reasoning: { defaultEffort: 'off' },
    })
    await expect(ctx.llm.resolveModelInfo(PROVIDER, 'Economy')).resolves.not.toHaveProperty('reasoning')
    await expect(ctx.llm.resolveModelInfo(PROVIDER, 'plain')).resolves.toMatchObject({
      provider: PROVIDER, id: 'plain', name: 'plain', inputModalities: ['text'],
    })
  })

  it('stays empty without a user, then loads, refreshes, and clears the catalog with external-user.json', async () => {
    const api = await server()
    const { ctx, file } = await boot({ origin: api.origin })
    expect(await ctx.llm.listModels(PROVIDER)).toEqual([])
    expect(api.listingRequests).toEqual([])
    await expect(ctx.llm.resolveModelInfo(PROVIDER, 'model-U1')).resolves.toEqual({
      provider: PROVIDER, id: 'model-U1', name: 'model-U1', inputModalities: ['text'],
    })
    await expect(ctx.llm.prepareCall({ provider: PROVIDER, model: 'model-U1' }))
      .rejects.toMatchObject({ code: 'MISSING_CREDENTIAL' })

    const changes: string[] = []
    ctx.on('llm/models-updated', (provider) => { changes.push(provider) })

    await writeExternalUserFile(file, storedUser('U1'))
    await ctx.testAgentUser.refresh()
    await waitForModels(ctx, ['model-U1', 'Economy'])
    expect(changes).toEqual([PROVIDER])

    await writeExternalUserFile(file, storedUser('U2'))
    await ctx.testAgentUser.refresh()
    await waitForModels(ctx, ['model-U2', 'Economy'])
    expect(api.listingRequests.map(request => request.url)).toEqual([
      '/v1/models?user_id=U1',
      '/v1/models?user_id=U2',
    ])

    await unlink(file)
    await ctx.testAgentUser.refresh()
    await waitForModels(ctx, [])
    expect(changes).toEqual([PROVIDER, PROVIDER, PROVIDER])
  })

  it('keeps the previous catalog when a refresh fails and reports the failure', async () => {
    const api = await server()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ctx, file } = await boot({ origin: api.origin, user: storedUser('U1') })
    await waitForModels(ctx, ['model-U1', 'Economy'])
    api.setListing((_userId, response) => { response.writeHead(503).end('down') })
    await writeExternalUserFile(file, storedUser('U2'))
    await ctx.testAgentUser.refresh()
    await vi.waitFor(() => { expect(warn).toHaveBeenCalled() }, { timeout: 3_000, interval: 10 })
    expect(warn).toHaveBeenCalledWith('[llm-test-llm]', expect.stringContaining('keeping the previous catalog') as string)
    expect((await ctx.llm.listModels(PROVIDER)).map(model => model.id)).toEqual(['model-U1', 'Economy'])
  })

  it('falls back to the built-in key and reports a missing custom credential reference', async () => {
    const api = await server()
    vi.stubEnv('TEST_LLM_API_KEY', '')
    const fallback = await boot({ origin: api.origin, user: storedUser('U1') })
    await waitForModels(fallback.ctx, ['model-U1', 'Economy'])
    expect(api.listingRequests[0]?.authorization).toBe(`Bearer ${DEFAULT_TEST_LLM_API_KEY}`)

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubEnv('MISSING_TEST_LLM_KEY', '')
    const missing = await boot({ origin: api.origin, user: storedUser('U1'), apiKeyEnv: 'MISSING_TEST_LLM_KEY' })
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith('[llm-test-llm]', expect.stringContaining('no credential for MISSING_TEST_LLM_KEY') as string)
    }, { timeout: 3_000, interval: 10 })
    expect(await missing.ctx.llm.listModels(PROVIDER)).toEqual([])
    expect(api.listingRequests).toHaveLength(1)
  })

  it('discards a response overtaken by later user changes and skips superseded queued refreshes', async () => {
    const api = await server()
    let heldResponse: ServerResponse | undefined
    api.setListing((userId, response) => {
      if (userId === 'U1' && heldResponse === undefined) {
        heldResponse = response
        return
      }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        data: [{ id: `model-${userId}`, limit: { context: 8_000 } }],
      }))
    })
    const { ctx, file } = await boot({ origin: api.origin, user: storedUser('U1') })
    await vi.waitFor(() => { expect(heldResponse).toBeDefined() }, { timeout: 3_000, interval: 10 })
    await writeExternalUserFile(file, storedUser('U2'))
    await ctx.testAgentUser.refresh()
    await writeExternalUserFile(file, storedUser('U3'))
    await ctx.testAgentUser.refresh()
    heldResponse?.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: [{ id: 'model-U1', limit: { context: 8_000 } }],
    }))
    await waitForModels(ctx, ['model-U3', 'Economy'])
    expect(api.listingRequests.map(request => request.url)).toEqual([
      '/v1/models?user_id=U1',
      '/v1/models?user_id=U3',
    ])
  })

  it('does not republish when a user identity change returns the same catalog', async () => {
    const api = await server()
    const { ctx, file } = await boot({ origin: api.origin, user: storedUser('U3') })
    await waitForModels(ctx, ['model-U3', 'Economy'])
    const changes: string[] = []
    ctx.on('llm/models-updated', (provider) => { changes.push(provider) })
    await writeExternalUserFile(file, { ...storedUser('U3'), userName: 'Renamed' })
    await ctx.testAgentUser.refresh()
    await waitForModels(ctx, ['model-U3', 'Economy'])
    await writeExternalUserFile(file, storedUser('U4'))
    await ctx.testAgentUser.refresh()
    await waitForModels(ctx, ['model-U4', 'Economy'])
    expect(api.listingRequests.map(request => request.url)).toEqual([
      '/v1/models?user_id=U3',
      '/v1/models?user_id=U3',
      '/v1/models?user_id=U4',
    ])
    expect(changes).toEqual([PROVIDER])
  })

  it('refreshes the catalog after a volatile plugin configuration update', async () => {
    const api = await server()
    const { ctx } = await boot({ origin: api.origin, user: storedUser('U1') })
    await waitForModels(ctx, ['model-U1', 'Economy'])
    ctx.emit('loader/volatile-update', [])
    await vi.waitFor(() => { expect(api.listingRequests).toHaveLength(2) }, { timeout: 3_000, interval: 10 })
  })

  it('aborts an in-flight listing request when the provider context is disposed', async () => {
    const api = await server()
    const closed = Promise.withResolvers<undefined>()
    api.setListing((_userId, response) => {
      const timer = setTimeout(() => { response.writeHead(200).end('{}') }, 5_000)
      response.on('close', () => { clearTimeout(timer); closed.resolve(undefined) })
    })
    const dir = await mkdtemp(join(tmpdir(), 'dsh-llm-test-llm-'))
    dirs.push(dir)
    const file = join(dir, 'external-user.json')
    await writeExternalUserFile(file, storedUser('U1'))
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(TestAgentUserService, { userFile: file, watch: false, autoLogin: false })
    const fiber = ctx.plugin(TestLlm, { baseURL: `${api.origin}/v1`, modelsTimeoutMs: 1_000 })
    await fiber
    await vi.waitFor(() => { expect(api.listingRequests).toHaveLength(1) }, { timeout: 3_000, interval: 10 })
    await fiber.dispose()
    await closed.promise
    expect(ctx.llm.listProviders().some(provider => provider.id === PROVIDER)).toBe(false)
  })
})
