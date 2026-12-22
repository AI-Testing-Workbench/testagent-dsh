// test-workbench_change - new file
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('open', () => ({ default: vi.fn(async () => undefined) }))
import {
  generateAppCode,
  loginTestAgentUser,
  normalizeServiceOrigin,
} from '../src/login.ts'

const AUTH = 'https://auth.example.test'
const GATEWAY = 'https://gateway.example.test'

afterEach(() => {
  vi.restoreAllMocks()
})

function response(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 })
}

describe('enterprise login flow', () => {
  it('generates XXXX-XXXX app codes and validates configured origins', () => {
    expect(generateAppCode()).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/u)
    expect(normalizeServiceOrigin('https://auth.example.test/', 'authBaseUrl')).toBe(AUTH)
    for (const invalid of [
      'not a url',
      'ftp://auth.example.test',
      'https://auth.example.test/path',
      'https://user:pass@auth.example.test',
      'https://auth.example.test?x=1',
      'https://auth.example.test#frag',
    ]) {
      expect(() => normalizeServiceOrigin(invalid, 'authBaseUrl'))
        .toThrow(expect.objectContaining({ code: 'TESTAGENT_USER_CONFIG_INVALID' }))
    }
  })

  it('opens the sign-in URL, polls relate-token, and returns the normalized user', async () => {
    const lines: string[] = []
    const openBrowser = vi.fn(async () => undefined)
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      expect(url).toMatch(/^https:\/\/gateway\.example\.test\/login\/relate-token\?appCode=[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/u)
      return response({
        returnCode: 'SUC0000',
        body: { employeeId: 'E1', userName: 'Alice', sapId: 'S1', token: 'token', pathName: 'Root' },
      })
    })
    const user = await loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: true,
      openBrowser,
      fetch: fetchMock,
      sleep: async () => undefined,
      now: () => 0,
      writeLine: line => lines.push(line),
    })
    expect(user).toMatchObject({ userId: 'E1', employeeId: 'E1', userName: 'Alice', sapId: 'S1', token: 'token' })
    expect(openBrowser).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/auth\.example\.test\/sign-in\?app_code=/u))
    expect(lines.join('\n')).toContain('sign-in')
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('retries after network, response, and payload failures and preserves the login URL when opening fails', async () => {
    const lines: string[] = []
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls += 1
      if (calls === 1) throw new TypeError('network down')
      if (calls === 2) return new Response('bad gateway', { status: 502 })
      if (calls === 3) return new Response('{not json', { status: 200 })
      if (calls === 4) return response(null)
      if (calls === 5) return response({ returnCode: 'FAIL' })
      return response({ returnCode: 'SUC0000', body: { employeeId: 'E2', userName: 'Bob', sapId: 'S2', token: 't2' } })
    })
    const controller = new AbortController()
    const user = await loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: true,
      signal: controller.signal,
      openBrowser: async () => { throw new Error('no browser') },
      fetch: fetchMock,
      sleep: async () => undefined,
      now: () => 0,
      writeLine: line => lines.push(line),
    })
    expect(user.userId).toBe('E2')
    expect(fetchMock).toHaveBeenCalledTimes(6)
    expect(lines.join('\n')).toContain('open the URL above manually')
  })

  it('uses the default browser opener, fetch, clock, sleep, and stderr writer', async () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response({
      returnCode: 'SUC0000',
      body: { employeeId: 'E3', userName: 'Carol', sapId: 'S3', token: 't3' },
    }))
    const user = await loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: true,
    })
    expect(user.userId).toBe('E3')
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(write).toHaveBeenCalledWith(expect.stringContaining('sign-in'))
  })

  it('rejects an aborted poll and an AbortError reaching fetch', async () => {
    const controller = new AbortController()
    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      signal: controller.signal,
      openBrowser: async () => undefined,
      fetch: vi.fn(async () => {
        controller.abort()
        return response({ returnCode: 'WAIT' })
      }),
      sleep: async () => undefined,
      now: () => 0,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })

    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      fetch: vi.fn(async () => { throw new DOMException('aborted', 'AbortError') }),
      sleep: async () => undefined,
      now: () => 0,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
  })

  it('treats a fetch failure after signal abort as cancellation', async () => {
    const controller = new AbortController()
    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      signal: controller.signal,
      openBrowser: async () => undefined,
      fetch: vi.fn(async () => {
        controller.abort()
        throw new TypeError('request aborted')
      }),
      sleep: async () => undefined,
      now: () => 0,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
  })

  it('short-circuits the default sleep when the signal aborts while computing the deadline', async () => {
    const controller = new AbortController()
    let calls = 0
    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      signal: controller.signal,
      openBrowser: async () => undefined,
      fetch: vi.fn(async () => response({ returnCode: 'WAIT' })),
      now: () => {
        calls += 1
        if (calls === 2) controller.abort()
        return 0
      },
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
  })

  it('rejects when the default sleep is aborted and when cancellation happens after a poll delay', async () => {
    const controller = new AbortController()
    const pending = loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1000,
      loginTimeoutMs: 5000,
      autoOpenBrowser: false,
      signal: controller.signal,
      openBrowser: async () => undefined,
      fetch: vi.fn(async () => response({ returnCode: 'WAIT' })),
      writeLine: () => {},
    })
    setTimeout(() => { controller.abort() }, 1)
    await expect(pending).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })

    const controller2 = new AbortController()
    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      signal: controller2.signal,
      openBrowser: async () => undefined,
      fetch: vi.fn(async () => response({ returnCode: 'WAIT' })),
      sleep: async () => { controller2.abort() },
      now: () => 0,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
  })

  it('times out when the gateway never returns a user', async () => {
    let now = 0
    const fetchMock = vi.fn(async () => response({ returnCode: 'WAIT' }))
    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 3,
      loginTimeoutMs: 5,
      autoOpenBrowser: false,
      fetch: fetchMock,
      sleep: async (ms) => { now += ms },
      now: () => now,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_TIMEOUT' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('cancels before issuing a request when already aborted and rejects incomplete success payloads', async () => {
    const aborted = new AbortController()
    aborted.abort()
    const fetchMock = vi.fn(async (): Promise<Response> => response({ returnCode: 'WAIT' }))
    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      signal: aborted.signal,
      fetch: fetchMock,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_CANCELLED' })
    expect(fetchMock).not.toHaveBeenCalled()

    await expect(loginTestAgentUser({
      authBaseUrl: AUTH,
      gatewayBaseUrl: GATEWAY,
      pollIntervalMs: 1,
      loginTimeoutMs: 1000,
      autoOpenBrowser: false,
      fetch: vi.fn(async (): Promise<Response> => response({ returnCode: 'SUC0000', body: { token: 'only-token' } })),
      sleep: async () => undefined,
      now: () => 0,
      writeLine: () => {},
    })).rejects.toMatchObject({ code: 'TESTAGENT_USER_LOGIN_RESPONSE_INVALID' })
  })
})
