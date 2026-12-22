// test-workbench_change - new file
/** Enterprise sign-in flow: app_code browser redirect with relate-token polling. */

import { randomInt } from 'node:crypto'
import open from 'open'
import { TestAgentUserError } from './error.ts'
import { validateTestAgentUser, type TestAgentLoginResponse, type TestAgentUser } from './types.ts'

const ENCODED_DEFAULT_AUTH_BASE_URL = 'aHR0cHM6Ly90ZXN0aHViLnBhYXMuY21iY2hpbmEuY24='
const ENCODED_DEFAULT_GATEWAY_BASE_URL = 'aHR0cHM6Ly90ZXN0aHViLWdhdGV3YXkucGFhcy5jbWJjaGluYS5jbg=='
/** Default internal sign-in page origin. */
export const DEFAULT_AUTH_BASE_URL = Buffer.from(ENCODED_DEFAULT_AUTH_BASE_URL, 'base64').toString('utf8')
/** Default internal gateway origin serving relate-token polling. */
export const DEFAULT_GATEWAY_BASE_URL = Buffer.from(ENCODED_DEFAULT_GATEWAY_BASE_URL, 'base64').toString('utf8')
/** Default delay between relate-token polls. */
export const DEFAULT_POLL_INTERVAL_MS = 3000
/** Default total login deadline. */
export const DEFAULT_LOGIN_TIMEOUT_MS = 300_000

const APP_CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const LOGIN_SUCCESS_CODE = 'SUC0000'

/**
 * Normalize one configured service origin.
 * @param value - configured URL.
 * @param field - configuration field named in errors.
 * @returns the origin without a trailing slash.
 * @throws TestAgentUserError `TESTAGENT_USER_CONFIG_INVALID` when the URL is not a plain HTTP(S) origin.
 */
export function normalizeServiceOrigin(value: string, field: 'authBaseUrl' | 'gatewayBaseUrl'): string {
  let url: URL
  try {
    url = new URL(value)
  } catch (error) {
    throw new TestAgentUserError(`testagent-user: ${field} must be a valid HTTP(S) URL`, 'TESTAGENT_USER_CONFIG_INVALID', { cause: error })
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:')
    || url.username !== '' || url.password !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new TestAgentUserError(`testagent-user: ${field} must be an HTTP(S) origin without credentials, path, query, or fragment`, 'TESTAGENT_USER_CONFIG_INVALID')
  }
  return url.origin
}

/**
 * Generate the one-time app code shown in the browser sign-in URL.
 * @returns an 8-character `XXXX-XXXX` code.
 */
export function generateAppCode(): string {
  const segment = (): string => Array.from({ length: 4 }, () => APP_CODE_CHARS[randomInt(APP_CODE_CHARS.length)]).join('')
  return `${segment()}-${segment()}`
}

/** Injectable operations and persistent configuration for one login attempt. */
export interface LoginTestAgentUserOptions {
  /** Sign-in page origin. */
  readonly authBaseUrl: string
  /** Gateway origin serving relate-token polling. */
  readonly gatewayBaseUrl: string
  /** Delay between polls in milliseconds. */
  readonly pollIntervalMs: number
  /** Total attempt deadline in milliseconds. */
  readonly loginTimeoutMs: number
  /** Whether to ask the OS to open the browser. */
  readonly autoOpenBrowser: boolean
  /** Cancels the attempt. */
  readonly signal?: AbortSignal
  /** Fetch implementation; defaults to global fetch. */
  readonly fetch?: typeof fetch
  /** Browser opener; defaults to the `open` package. */
  readonly openBrowser?: (url: string) => Promise<unknown>
  /** Delay primitive; defaults to a signal-aware timer. */
  readonly sleep?: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  /** Clock; defaults to `Date.now`. */
  readonly now?: () => number
  /** Diagnostic line writer; defaults to stderr. */
  readonly writeLine?: (line: string) => void
}

function abortError(): TestAgentUserError {
  return new TestAgentUserError('testagent-user: sign-in was cancelled', 'TESTAGENT_USER_LOGIN_CANCELLED')
}

function timeoutError(timeoutMs: number): TestAgentUserError {
  return new TestAgentUserError(
    `testagent-user: sign-in timed out after ${String(timeoutMs)}ms; run the command again to obtain a new sign-in URL`,
    'TESTAGENT_USER_LOGIN_TIMEOUT',
  )
}

function abortableSleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError())
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, milliseconds)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Run the enterprise sign-in redirect and poll until the gateway returns a user.
 * @param options - endpoints, timing, cancellation, and testable I/O operations.
 * @returns the validated user returned by the sign-in gateway.
 * @throws TestAgentUserError on cancellation, timeout, or an invalid success response.
 */
export async function loginTestAgentUser(options: LoginTestAgentUserOptions): Promise<TestAgentUser> {
  if (options.signal?.aborted) throw abortError()
  const fetchImpl = options.fetch ?? fetch
  const openBrowser = options.openBrowser ?? (async (url: string) => { await open(url) })
  const sleep = options.sleep ?? abortableSleep
  const now = options.now ?? Date.now
  const writeLine = options.writeLine ?? ((line: string) => { process.stderr.write(`${line}\n`) })
  const appCode = generateAppCode()
  const base = options.authBaseUrl.replace(/\/+$/u, '')
  const gateway = options.gatewayBaseUrl.replace(/\/+$/u, '')
  const loginUrl = `${base}/sign-in?app_code=${encodeURIComponent(appCode)}`
  const pollUrl = `${gateway}/login/relate-token?appCode=${encodeURIComponent(appCode)}`

  writeLine(`[testagent-user] Open this URL to sign in: ${loginUrl}`)
  if (options.autoOpenBrowser) {
    try {
      await openBrowser(loginUrl)
    } catch (_browserOpenFailed) {
      writeLine('[testagent-user] Could not open the browser automatically; open the URL above manually.')
    }
  }

  const deadline = now() + options.loginTimeoutMs
  while (true) {
    if (options.signal?.aborted) throw abortError()
    const remaining = deadline - now()
    if (remaining <= 0) throw timeoutError(options.loginTimeoutMs)
    const wait = Math.min(Math.max(1, options.pollIntervalMs), remaining)
    await sleep(wait, options.signal)
    if (options.signal?.aborted) throw abortError()

    let response: Response
    try {
      response = await fetchImpl(pollUrl, { method: 'GET', ...options.signal === undefined ? {} : { signal: options.signal } })
    } catch (error) {
      if (options.signal?.aborted) throw abortError()
      if (error instanceof Error && error.name === 'AbortError') throw abortError()
      continue
    }
    if (!response.ok) continue
    let data: unknown
    try {
      data = JSON.parse(await response.text())
    } catch (_invalidJson) {
      continue
    }
    if (typeof data !== 'object' || data === null) continue
    const result = data as TestAgentLoginResponse
    if (result.returnCode !== LOGIN_SUCCESS_CODE || result.body === undefined) continue
    const user = validateTestAgentUser(result.body)
    if (user === undefined) {
      throw new TestAgentUserError(
        'testagent-user: the sign-in gateway returned an incomplete user record',
        'TESTAGENT_USER_LOGIN_RESPONSE_INVALID',
      )
    }
    return user
  }
}
