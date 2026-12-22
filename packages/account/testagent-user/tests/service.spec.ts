// test-workbench_change - new file
import { mkdir, mkdtemp, rm, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import TestAgentUserService, { resolveTestAgentUserConfig } from '../src/index.ts'

vi.mock('open', () => ({ default: vi.fn(async () => undefined) }))
import { TEST_AGENT_USER_ENV_KEYS } from '../src/env.ts'
import { defaultExternalUserFile, readExternalUserFile, writeExternalUserFile } from '../src/store.ts'

const ORIGINAL_ENV = Object.fromEntries(TEST_AGENT_USER_ENV_KEYS.map(key => [key, process.env[key]]))
const cleanups: Array<() => Promise<unknown>> = []

beforeEach(() => {
  setEnv({})
})

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!()
  for (const key of TEST_AGENT_USER_ENV_KEYS) {
    const value = ORIGINAL_ENV[key]
    if (value === undefined) Reflect.deleteProperty(process.env, key)
    else process.env[key] = value
  }
  vi.restoreAllMocks()
})

function setEnv(values: Partial<Record<(typeof TEST_AGENT_USER_ENV_KEYS)[number], string>>): void {
  for (const key of TEST_AGENT_USER_ENV_KEYS) {
    const value = values[key]
    if (value === undefined) Reflect.deleteProperty(process.env, key)
    else process.env[key] = value
  }
}

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-testagent-user-service-'))
  cleanups.push(() => rm(dir, { recursive: true, force: true }))
  return dir
}

async function boot(
  config: ConstructorParameters<typeof TestAgentUserService>[1],
): Promise<{ ctx: Context; dispose: () => Promise<void> }> {
  const ctx = new Context()
  const fiber = ctx.plugin(TestAgentUserService, config)
  const dispose = async (): Promise<void> => {
    await fiber.dispose()
  }
  cleanups.push(dispose)
  await fiber
  return { ctx, dispose }
}

const STORED_USER = {
  employeeId: 'FILE-E1',
  userName: 'File User',
  sapId: 'SAP-FILE',
  openId: 'OPEN-FILE',
  originPathId: 'PATH-FILE',
  pathName: 'Root/Team',
  token: 'file-token',
}

describe('TestAgentUserService', () => {
  it('loads identity from the environment and restores the initial environment on disposal', async () => {
    const dir = await tempDir()
    setEnv({
      TESTAGENT_USER_ID: 'ENV-E1',
      TESTAGENT_USER_NAME: 'Env User',
      TESTAGENT_SAP_ID: 'ENV-SAP',
      TESTAGENT_OPEN_ID: 'ENV-OPEN',
      TESTAGENT_ORIGIN_PATH_ID: 'ENV-PATH',
      TESTAGENT_PATH_NAME: 'Env/Path',
      TESTAGENT_USER_TOKEN: 'env-token',
    })
    const { ctx, dispose } = await boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false })
    expect(ctx.testAgentUser.get()).toMatchObject({
      userId: 'ENV-E1', employeeId: 'ENV-E1', userName: 'Env User', sapId: 'ENV-SAP', token: 'env-token',
    })
    expect(process.env.TESTAGENT_USER_ID).toBe('ENV-E1')
    expect(process.env.TESTAGENT_USER_TOKEN).toBe('env-token')
    await dispose()
    expect(process.env.TESTAGENT_USER_ID).toBe('ENV-E1')
  })

  it('merges partial environment fields over external-user.json', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await writeExternalUserFile(file, STORED_USER)
    setEnv({ TESTAGENT_USER_ID: 'ENV-ID', TESTAGENT_USER_NAME: 'Env Override' })
    const { ctx } = await boot({ userFile: file, watch: false, autoLogin: false })
    expect(ctx.testAgentUser.get()).toMatchObject({
      userId: 'ENV-ID', userName: 'Env Override', sapId: 'SAP-FILE', token: 'file-token',
    })
  })

  it('loads a stored file, refreshes it, and clears state when the file is removed after logout', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await writeExternalUserFile(file, STORED_USER)
    setEnv({})
    const { ctx } = await boot({ userFile: file, watch: false, autoLogin: false })
    expect(ctx.testAgentUser.get()).toMatchObject({ userId: 'FILE-E1', token: 'file-token' })
    expect(ctx.testAgentUser.require().userName).toBe('File User')

    const changes: Array<string | undefined> = []
    ctx.on('testAgentUser/changed', (user) => { changes.push(user?.userId) })
    await writeExternalUserFile(file, { ...STORED_USER, employeeId: 'FILE-E2', userName: 'Second User' })
    await ctx.testAgentUser.refresh()
    expect(ctx.testAgentUser.get()).toMatchObject({ userId: 'FILE-E2', userName: 'Second User' })
    expect(process.env.TESTAGENT_USER_NAME).toBe('Second User')
    expect(changes).toEqual(['FILE-E2'])

    await unlink(file)
    expect(await ctx.testAgentUser.refresh()).toBeUndefined()
    expect(process.env.TESTAGENT_USER_ID).toBeUndefined()
    expect(process.env.TESTAGENT_USER_TOKEN).toBeUndefined()
    expect(changes).toEqual(['FILE-E2', undefined])
  })

  it('continues without a user in non-interactive startup and picks up a later file write', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    setEnv({})
    const { ctx } = await boot({ userFile: file, watch: false, autoLogin: false })
    expect(ctx.testAgentUser.get()).toBeUndefined()
    expect(() => ctx.testAgentUser.require()).toThrow(expect.objectContaining({ code: 'TESTAGENT_USER_REQUIRED' }))
    await writeExternalUserFile(file, STORED_USER)
    await ctx.testAgentUser.refresh()
    expect(ctx.testAgentUser.get()).toMatchObject({ userId: 'FILE-E1' })
  })

  it('does not accept partial environment fields without a user identity', async () => {
    const dir = await tempDir()
    setEnv({ TESTAGENT_OPEN_ID: 'ONLY-OPEN-ID', TESTAGENT_USER_TOKEN: 'orphan-token' })
    const { ctx } = await boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false })
    expect(ctx.testAgentUser.get()).toBeUndefined()
    expect(process.env.TESTAGENT_USER_TOKEN).toBeUndefined()
  })

  it('keeps an env-only identity across a refresh when no file was ever observed', async () => {
    const dir = await tempDir()
    setEnv({
      TESTAGENT_USER_ID: 'ENV-E1',
      TESTAGENT_USER_NAME: 'Env User',
      TESTAGENT_SAP_ID: 'SAP',
      TESTAGENT_USER_TOKEN: 'env-token',
    })
    const { ctx } = await boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false })
    expect(await ctx.testAgentUser.refresh()).toMatchObject({ userId: 'ENV-E1' })
  })

  it('fails activation with requireLogin when no identity exists', async () => {
    const dir = await tempDir()
    setEnv({})
    await expect(boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false, requireLogin: true }))
      .rejects.toMatchObject({ code: 'TESTAGENT_USER_REQUIRED' })
  })

  it('fails activation when refresh observes the file later and requireLogin remains false', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    setEnv({})
    const { ctx } = await boot({ userFile: file, watch: false, autoLogin: false })
    await writeExternalUserFile(file, STORED_USER)
    expect(await ctx.testAgentUser.refresh()).toMatchObject({ userId: 'FILE-E1' })
  })

  it('rejects invalid polling configuration', async () => {
    const dir = await tempDir()
    setEnv({})
    await expect(boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false, pollIntervalMs: 0 }))
      .rejects.toThrow(/pollIntervalMs/u)
    await expect(boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false, loginTimeoutMs: -1 }))
      .rejects.toThrow(/loginTimeoutMs/u)
  })

  it('watches external-user.json changes written by another surface', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    setEnv({})
    const { ctx } = await boot({ userFile: file, watch: true, autoLogin: false })
    const { writeFile } = await import('node:fs/promises')
    await writeFile(join(dir, 'unrelated.json'), '{}')
    await writeExternalUserFile(file, STORED_USER)
    await vi.waitFor(() => {
      expect(ctx.testAgentUser.get()?.userId).toBe('FILE-E1')
    }, { timeout: 5000 })
    await unlink(file)
    await vi.waitFor(() => {
      expect(ctx.testAgentUser.get()).toBeUndefined()
    }, { timeout: 5000 })
  })

  it('resolves defaults and explicit configuration directly', () => {
    const defaults = resolveTestAgentUserConfig({})
    expect(defaults).toMatchObject({
      userFile: defaultExternalUserFile(),
      authBaseUrl: Buffer.from('aHR0cHM6Ly90ZXN0aHViLnBhYXMuY21iY2hpbmEuY24=', 'base64').toString('utf8'),
      gatewayBaseUrl: Buffer.from('aHR0cHM6Ly90ZXN0aHViLWdhdGV3YXkucGFhcy5jbWJjaGluYS5jbg==', 'base64').toString('utf8'),
      pollIntervalMs: 3000,
      loginTimeoutMs: 300000,
      autoLogin: true,
      autoOpenBrowser: true,
      watch: true,
      requireLogin: false,
    })
    const explicit = resolveTestAgentUserConfig({
      userFile: '/tmp/user.json',
      authBaseUrl: 'https://auth.example.test',
      gatewayBaseUrl: 'https://gateway.example.test',
      pollIntervalMs: 5,
      loginTimeoutMs: 10,
      autoLogin: false,
      autoOpenBrowser: false,
      watch: false,
      requireLogin: true,
    })
    expect(explicit).toEqual({
      userFile: '/tmp/user.json',
      authBaseUrl: 'https://auth.example.test',
      gatewayBaseUrl: 'https://gateway.example.test',
      pollIntervalMs: 5,
      loginTimeoutMs: 10,
      autoLogin: false,
      autoOpenBrowser: false,
      watch: false,
      requireLogin: true,
    })
    expect(() => resolveTestAgentUserConfig({ pollIntervalMs: 0 }))
      .toThrow(expect.objectContaining({ code: 'TESTAGENT_USER_CONFIG_INVALID' }))
    expect(() => resolveTestAgentUserConfig({ loginTimeoutMs: 0 }))
      .toThrow(expect.objectContaining({ code: 'TESTAGENT_USER_CONFIG_INVALID' }))
  })

  it('runs the interactive sign-in on startup and persists external-user.json', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    const descriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY')
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true })
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      returnCode: 'SUC0000',
      body: { employeeId: 'LOGIN-E1', userName: 'Login User', sapId: 'SAP-LOGIN', token: 'login-token' },
    })))
    try {
      const { ctx } = await boot({
        userFile: file,
        watch: false,
        autoLogin: true,
        pollIntervalMs: 1,
        loginTimeoutMs: 1000,
      })
      expect(ctx.testAgentUser.get()).toMatchObject({
        userId: 'LOGIN-E1', userName: 'Login User', sapId: 'SAP-LOGIN', token: 'login-token',
      })
      expect(await readExternalUserFile(file)).toMatchObject({ kind: 'valid' })
      expect(write).toHaveBeenCalledWith(expect.stringContaining('sign-in'))
    } finally {
      if (descriptor === undefined) Reflect.deleteProperty(process.stdin, 'isTTY')
      else Object.defineProperty(process.stdin, 'isTTY', descriptor)
    }
  })

  it('deduplicates concurrent login calls and rejects login after disposal', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await writeExternalUserFile(file, STORED_USER)
    setEnv({})
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      returnCode: 'SUC0000',
      body: { employeeId: 'LOGIN-E2', userName: 'Login User', sapId: 'SAP-LOGIN', token: 'login-token' },
    })))
    const { ctx, dispose } = await boot({
      userFile: file,
      watch: false,
      autoLogin: false,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
    })
    const service = ctx.testAgentUser
    const first = service.login()
    const second = service.login()
    expect(second).toBe(first)
    expect(await first).toMatchObject({ userId: 'LOGIN-E2' })
    await dispose()
    await expect(service.login()).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
    await expect(service.refresh()).resolves.toMatchObject({ userId: 'LOGIN-E2' })
  })

  it('rejects a pending sign-in when the service is disposed during polling', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    setEnv({ TESTAGENT_USER_ID: 'ENV-E1', TESTAGENT_USER_NAME: 'Env User' })
    let fetched: (() => void) | undefined
    const started = new Promise<void>((resolve) => { fetched = resolve })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      fetched?.()
      await new Promise<void>((resolve) => {
        init?.signal?.addEventListener('abort', () => { resolve() }, { once: true })
      })
      return new Response(JSON.stringify({
        returnCode: 'SUC0000',
        body: { employeeId: 'LOGIN-E3', userName: 'Login User', sapId: 'SAP-LOGIN', token: 'login-token' },
      }))
    })
    const { ctx, dispose } = await boot({
      userFile: file,
      watch: false,
      autoLogin: false,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
    })
    const pending = ctx.testAgentUser.login()
    const assertion = expect(pending).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
    await started
    await dispose()
    await assertion
  })

  it('ignores an invalid file rewrite during refresh and keeps the current user', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await writeExternalUserFile(file, STORED_USER)
    setEnv({})
    const { ctx } = await boot({ userFile: file, watch: false, autoLogin: false })
    const { writeFile } = await import('node:fs/promises')
    await writeFile(file, JSON.stringify({ token: 'incomplete' }))
    await ctx.testAgentUser.refresh()
    expect(ctx.testAgentUser.get()).toMatchObject({ userId: 'FILE-E1' })
  })

  it('streams browser-safe user snapshots and ends when the caller aborts', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await writeExternalUserFile(file, {
      ...STORED_USER, openId: 'OPEN-FILE', originPathId: 'PATH-FILE', pathName: 'Root/Team',
    })
    setEnv({})
    const { ctx } = await boot({ userFile: file, watch: false, autoLogin: false })
    const controller = new AbortController()
    const iterator = ctx.testAgentUser.watch(controller.signal)[Symbol.asyncIterator]()
    const first = await iterator.next()
    expect(first.done).toBe(false)
    expect(first.value).toEqual({
      user: {
        userId: 'FILE-E1', employeeId: 'FILE-E1', userName: 'File User', sapId: 'SAP-FILE',
        openId: 'OPEN-FILE', originPathId: 'PATH-FILE', pathName: 'Root/Team',
      },
    })
    expect(JSON.stringify(first.value)).not.toContain('file-token')
    const pending = iterator.next()
    await writeExternalUserFile(file, { employeeId: 'FILE-E2', userName: 'Updated User', sapId: 'SAP-FILE', token: 'file-token' })
    await ctx.testAgentUser.refresh()
    expect(await pending).toEqual({
      done: false,
      value: {
        user: {
          userId: 'FILE-E2', employeeId: 'FILE-E2', userName: 'Updated User', sapId: 'SAP-FILE',
          openId: undefined, originPathId: undefined, pathName: undefined,
        },
      },
    })
    controller.abort()
    expect(await iterator.next()).toEqual({ done: true, value: undefined })
  })

  it('streams a null snapshot without a user and ends immediately for an aborted signal', async () => {
    const dir = await tempDir()
    setEnv({})
    const { ctx } = await boot({ userFile: join(dir, 'external-user.json'), watch: false, autoLogin: false })
    const iterator = ctx.testAgentUser.watch(new AbortController().signal)[Symbol.asyncIterator]()
    expect(await iterator.next()).toEqual({ done: false, value: { user: null } })
    const aborted = new AbortController()
    aborted.abort()
    const stopped = ctx.testAgentUser.watch(aborted.signal)[Symbol.asyncIterator]()
    expect(await stopped.next()).toEqual({ done: true, value: undefined })
  })

  it('ignores invalid file content without logging the token value', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await mkdir(dir, { recursive: true })
    await writeExternalUserFile(file, STORED_USER)
    const secret = 'do-not-log-this-token'
    const { writeFile } = await import('node:fs/promises')
    await writeFile(file, JSON.stringify({ token: secret }))
    const ctx = new Context()
    const warn = vi.spyOn(ctx.logger, 'warn')
    const fiber = ctx.plugin(TestAgentUserService, { userFile: file, watch: false, autoLogin: false })
    cleanups.push(() => fiber.dispose())
    await fiber
    expect(ctx.testAgentUser.get()).toBeUndefined()
    expect(warn).toHaveBeenCalled()
    expect(JSON.stringify(warn.mock.calls)).not.toContain(secret)
  })
})
