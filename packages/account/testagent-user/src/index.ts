// test-workbench_change - new file
/**
 * Enterprise TestAgent user login, external-user.json storage, and environment
 * injection. The login and file format match the VS Code workbench and CLI
 * implementations so one `~/.local/share/testagent/external-user.json` serves
 * every TestAgent surface.
 * @module @deepseek-ai/dsh-testagent-user
 */

import { mkdir } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { watch as chokidarWatch } from 'chokidar'
import {
  applyTestAgentUserEnv,
  readTestAgentUserEnv,
  TEST_AGENT_USER_ENV_KEYS,
  type TestAgentUserEnvKey,
} from './env.ts'
import { TestAgentUserError } from './error.ts'
import {
  DEFAULT_AUTH_BASE_URL,
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_LOGIN_TIMEOUT_MS,
  DEFAULT_POLL_INTERVAL_MS,
  loginTestAgentUser,
  normalizeServiceOrigin,
} from './login.ts'
import {
  defaultExternalUserFile,
  readExternalUserFile,
  writeExternalUserFile,
} from './store.ts'
import {
  hasTestAgentIdentity,
  normalizeUserFields,
  type TestAgentUser,
  type TestAgentUserSnapshot,
} from './types.ts'

export { TestAgentUserError, type TestAgentUserErrorCode } from './error.ts'
export {
  applyTestAgentUserEnv,
  readTestAgentUserEnv,
  TEST_AGENT_USER_ENV,
  TEST_AGENT_USER_ENV_KEYS,
  testAgentUserEnvEntries,
  type TestAgentUserEnvKey,
} from './env.ts'
export {
  DEFAULT_AUTH_BASE_URL,
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_LOGIN_TIMEOUT_MS,
  DEFAULT_POLL_INTERVAL_MS,
  generateAppCode,
  loginTestAgentUser,
  normalizeServiceOrigin,
  type LoginTestAgentUserOptions,
} from './login.ts'
export {
  clearExternalUserFile,
  defaultExternalUserFile,
  EXTERNAL_USER_FILENAME,
  readExternalUserFile,
  TESTAGENT_DATA_DIRECTORY,
  writeExternalUserFile,
  type ExternalUserFileRead,
} from './store.ts'
export {
  hasTestAgentIdentity,
  normalizeTestAgentUser,
  normalizeUserFields,
  validateTestAgentUser,
  type TestAgentLoginResponse,
  type TestAgentUser,
  type TestAgentUserSnapshot,
  type TestAgentUserView,
} from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    testAgentUser: TestAgentUserService
  }

  interface Events {
    /**
     * The resolved TestAgent user changed, including clearing on logout or file removal.
     * @param user - current user snapshot, or undefined when no user is available.
     * @mode emit
     */
    'testAgentUser/changed'(user: TestAgentUser | undefined): void
  }
}

/** Plugin configuration for the enterprise user store and login flow. */
export interface Config {
  /** Path to external-user.json; defaults to `$XDG_DATA_HOME/testagent/external-user.json`. */
  userFile?: string
  /** Enterprise sign-in page origin. */
  authBaseUrl?: string
  /** Enterprise gateway origin serving relate-token polling. */
  gatewayBaseUrl?: string
  /** Milliseconds between relate-token polls. */
  pollIntervalMs?: number
  /** Total login deadline in milliseconds. */
  loginTimeoutMs?: number
  /** Start the browser sign-in flow when no user is available interactively. */
  autoLogin?: boolean
  /** Ask the OS to open the sign-in URL in the browser. */
  autoOpenBrowser?: boolean
  /** Watch external-user.json for changes made by other TestAgent surfaces. */
  watch?: boolean
  /** Fail activation instead of continuing when no user can be resolved. */
  requireLogin?: boolean
}

/** Schemastery validation for {@link Config}. */
export const Config: z<Config> = z.object({
  userFile: z.string(),
  authBaseUrl: z.string(),
  gatewayBaseUrl: z.string(),
  pollIntervalMs: z.number().min(1).default(DEFAULT_POLL_INTERVAL_MS),
  loginTimeoutMs: z.number().min(1).default(DEFAULT_LOGIN_TIMEOUT_MS),
  autoLogin: z.boolean().default(true),
  autoOpenBrowser: z.boolean().default(true),
  watch: z.boolean().default(true),
  requireLogin: z.boolean().default(false),
})

interface ResolvedSpec {
  readonly userFile: string
  readonly authBaseUrl: string
  readonly gatewayBaseUrl: string
  readonly pollIntervalMs: number
  readonly loginTimeoutMs: number
  readonly autoLogin: boolean
  readonly autoOpenBrowser: boolean
  readonly watch: boolean
  readonly requireLogin: boolean
}

/**
 * Resolve omitted plugin configuration fields into the concrete values used at runtime.
 * @param config - plugin configuration that may omit defaults.
 * @returns the validated runtime configuration.
 * @throws TestAgentUserError `TESTAGENT_USER_CONFIG_INVALID` for invalid endpoints or timing values.
 */
export function resolveTestAgentUserConfig(config: Config): ResolvedSpec {
  const pollIntervalMs = config.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  const loginTimeoutMs = config.loginTimeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS
  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1) {
    throw new TestAgentUserError('testagent-user: pollIntervalMs must be a positive integer', 'TESTAGENT_USER_CONFIG_INVALID')
  }
  if (!Number.isSafeInteger(loginTimeoutMs) || loginTimeoutMs < 1) {
    throw new TestAgentUserError('testagent-user: loginTimeoutMs must be a positive integer', 'TESTAGENT_USER_CONFIG_INVALID')
  }
  return {
    userFile: config.userFile ?? defaultExternalUserFile(),
    authBaseUrl: normalizeServiceOrigin(config.authBaseUrl ?? DEFAULT_AUTH_BASE_URL, 'authBaseUrl'),
    gatewayBaseUrl: normalizeServiceOrigin(config.gatewayBaseUrl ?? DEFAULT_GATEWAY_BASE_URL, 'gatewayBaseUrl'),
    pollIntervalMs,
    loginTimeoutMs,
    autoLogin: config.autoLogin ?? true,
    autoOpenBrowser: config.autoOpenBrowser ?? true,
    watch: config.watch ?? true,
    requireLogin: config.requireLogin ?? false,
  }
}

function sameUser(left: TestAgentUser | undefined, right: TestAgentUser | undefined): boolean {
  if (left === right) return true
  if (left === undefined || right === undefined) return false
  const leftEntries = Object.entries(left).sort(([a], [b]) => a.localeCompare(b))
  const rightEntries = Object.entries(right).sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(leftEntries) === JSON.stringify(rightEntries)
}

/**
 * Resolve, store, and expose the signed-in enterprise TestAgent user.
 *
 * Resolution order is the initial process environment merged over the stored
 * file, then the stored file alone, then the browser sign-in flow when the
 * terminal is interactive. File changes refresh the in-process environment
 * variables and emit `testAgentUser/changed`.
 */
export class TestAgentUserService extends TypertRemoteService {
  static Config: z<Config> = Config

  private readonly spec: ResolvedSpec
  private readonly initialValues: Record<TestAgentUserEnvKey, string | undefined>
  private readonly lifetime = new AbortController()
  private user: TestAgentUser | undefined
  private fileObserved = false
  private closed = false
  private operations: Promise<void> = Promise.resolve()
  private watcher: ReturnType<typeof chokidarWatch> | undefined
  private loginPromise: Promise<TestAgentUser> | undefined
  private readonly observers = new Set<() => void>()

  /**
   * @param ctx - Cordis context that owns this service.
   * @param config - file location, login endpoints, timing, and startup policy.
   */
  constructor(ctx: Context, config: Config = {}) {
    super(ctx, 'testAgentUser')
    this.spec = resolveTestAgentUserConfig(config)
    this.initialValues = {} as Record<TestAgentUserEnvKey, string | undefined>
    for (const key of TEST_AGENT_USER_ENV_KEYS) this.initialValues[key] = process.env[key]
  }

  async* [Service.init](): AsyncGenerator<() => Promise<void> | void, void, void> {
    yield async () => {
      this.closed = true
      this.lifetime.abort()
      const watcher = this.watcher
      this.watcher = undefined
      if (watcher !== undefined) {
        const closing = watcher.close()
        /* v8 ignore start -- contain a late watcher error emitted while closing */
        watcher.on('error', () => {})
        /* v8 ignore stop */
        await closing
      }
      await this.operations
      this.restoreInitialEnvironment()
    }
    await this.initialize()
    if (this.spec.watch) await this.startWatcher()
  }

  /**
   * Read the current user snapshot.
   * @returns the current user, or undefined when no identity is available.
   */
  get(): TestAgentUser | undefined {
    return this.user
  }

  /**
   * Read the current user snapshot or fail with a stable code.
   * @returns the current user.
   * @throws TestAgentUserError `TESTAGENT_USER_REQUIRED` when no user is available.
   */
  require(): TestAgentUser {
    if (this.user === undefined) {
      throw new TestAgentUserError(
        'testagent-user: no signed-in enterprise user is available',
        'TESTAGENT_USER_REQUIRED',
      )
    }
    return this.user
  }

  /**
   * Re-read external-user.json and apply any change to the service and environment.
   * @returns the current user after the reload.
   */
  async refresh(): Promise<TestAgentUser | undefined> {
    const task = this.operations.then(() => this.reloadSafely())
    this.operations = task
    await task
    return this.user
  }

  /**
   * Run the browser sign-in flow and persist the resulting user file.
   * @returns the persisted user.
   * @throws TestAgentUserError on cancellation, timeout, or failed persistence.
   */
  login(): Promise<TestAgentUser> {
    if (this.loginPromise !== undefined) return this.loginPromise
    if (this.closed) {
      return Promise.reject(new TestAgentUserError('testagent-user: service is disposed', 'TESTAGENT_USER_LOGIN_CANCELLED'))
    }
    const pending = this.loginAndPersist().then((user) => {
      this.fileObserved = true
      this.applyUser(this.mergeWithEnvironment(user))
      return this.require()
    }).finally(() => {
      this.loginPromise = undefined
    })
    this.loginPromise = pending
    return pending
  }

  /**
   * Follow the browser-safe enterprise user as the Host resolves, changes, or clears it.
   * @param signal - the client observation lifetime.
   * @returns the current snapshot, then one snapshot per user change.
   */
  @Remote({ mode: 'stream' })
  async* watch(signal: AbortSignal): AsyncIterable<TestAgentUserSnapshot> {
    const combined = AbortSignal.any([signal, this.lifetime.signal])
    let wake = Promise.withResolvers<void>()
    let changed = true
    const notify = (): void => { changed = true; wake.resolve() }
    this.observers.add(notify)
    combined.addEventListener('abort', notify, { once: true })
    try {
      for (;;) {
        if (!changed) await wake.promise
        if (combined.aborted) return
        wake = Promise.withResolvers<void>()
        changed = false
        yield this.clientSnapshot()
      }
    } finally {
      this.observers.delete(notify)
      combined.removeEventListener('abort', notify)
    }
  }

  private clientSnapshot(): TestAgentUserSnapshot {
    const user = this.user
    if (user === undefined) return { user: null }
    return {
      user: {
        userId: user.userId,
        employeeId: user.employeeId,
        userName: user.userName,
        sapId: user.sapId,
        openId: user.openId,
        originPathId: user.originPathId,
        pathName: user.pathName,
      },
    }
  }

  private async initialize(): Promise<void> {
    const read = await readExternalUserFile(this.spec.userFile)
    if (read.kind === 'valid') {
      this.fileObserved = true
      this.applyUser(this.mergeWithEnvironment(read.user))
      return
    }
    if (read.kind === 'invalid') {
      this.ctx.logger.warn('testagent-user: ignoring %s because %s', this.spec.userFile, read.reason)
    }

    const envUser = this.environmentUser()
    if (envUser !== undefined) {
      this.applyUser(envUser)
      return
    }

    this.applyUser(undefined)
    const interactive = process.stdin.isTTY || process.stderr.isTTY
    if (this.spec.autoLogin && interactive) {
      const user = await this.login()
      this.ctx.logger.info('testagent-user: signed in as %s', user.userName)
      return
    }
    if (this.spec.requireLogin) {
      throw new TestAgentUserError(
        `testagent-user: no signed-in user is available in ${this.spec.userFile} or the environment`,
        'TESTAGENT_USER_REQUIRED',
      )
    }
    this.ctx.logger.debug(
      'testagent-user: no signed-in user is available in %s or the environment; continuing without user information',
      this.spec.userFile,
    )
  }

  private environmentFields(): TestAgentUser | undefined {
    const raw = readTestAgentUserEnv(this.initialValues)
    return Object.keys(raw).length === 0 ? undefined : raw
  }

  private environmentUser(): TestAgentUser | undefined {
    const raw = this.environmentFields()
    return raw !== undefined && hasTestAgentIdentity(raw) ? raw : undefined
  }

  private mergeWithEnvironment(fileUser: TestAgentUser): TestAgentUser {
    const envUser = this.environmentFields()
    if (envUser === undefined) return fileUser
    return normalizeUserFields({ ...fileUser, ...envUser })
  }

  private applyUser(next: TestAgentUser | undefined): void {
    const frozen = next === undefined ? undefined : Object.freeze({ ...next })
    const changed = !sameUser(this.user, frozen)
    this.user = frozen
    applyTestAgentUserEnv(process.env, frozen)
    if (changed) {
      this.ctx.emit('testAgentUser/changed', frozen)
      for (const notify of this.observers) notify()
    }
  }

  private forgetInitialEnvironment(): void {
    for (const key of TEST_AGENT_USER_ENV_KEYS) this.initialValues[key] = undefined
  }

  private restoreInitialEnvironment(): void {
    for (const key of TEST_AGENT_USER_ENV_KEYS) {
      const value = this.initialValues[key]
      if (value === undefined) Reflect.deleteProperty(process.env, key)
      else process.env[key] = value
    }
  }

  private async loginAndPersist(): Promise<TestAgentUser> {
    const user = await loginTestAgentUser({
      authBaseUrl: this.spec.authBaseUrl,
      gatewayBaseUrl: this.spec.gatewayBaseUrl,
      pollIntervalMs: this.spec.pollIntervalMs,
      loginTimeoutMs: this.spec.loginTimeoutMs,
      autoOpenBrowser: this.spec.autoOpenBrowser,
      signal: this.lifetime.signal,
    })
    if (this.closed) {
      throw new TestAgentUserError('testagent-user: sign-in was cancelled', 'TESTAGENT_USER_LOGIN_CANCELLED')
    }
    return writeExternalUserFile(this.spec.userFile, user)
  }

  private async reloadSafely(): Promise<void> {
    try {
      await this.reloadFromFile()
    } catch (error) {
      /* v8 ignore start -- readExternalUserFile contains read failures; remaining throws are listener exceptions */
      if (!this.closed) this.ctx.logger.warn('testagent-user: could not reload %s', this.spec.userFile, error)
      /* v8 ignore stop */
    }
  }

  private async reloadFromFile(): Promise<void> {
    if (this.closed) return
    const read = await readExternalUserFile(this.spec.userFile)
    if (read.kind === 'valid') {
      this.fileObserved = true
      this.applyUser(this.mergeWithEnvironment(read.user))
      return
    }
    if (read.kind === 'missing') {
      if (this.fileObserved) {
        this.fileObserved = false
        this.forgetInitialEnvironment()
        this.applyUser(undefined)
      }
      return
    }
    this.ctx.logger.warn('testagent-user: ignoring %s because %s', this.spec.userFile, read.reason)
  }

  private async startWatcher(): Promise<void> {
    const directory = dirname(this.spec.userFile)
    const filename = basename(this.spec.userFile)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const watcher = chokidarWatch(directory, {
      ignoreInitial: true,
      depth: 0,
    })
    this.watcher = watcher
    const enqueueReload = (): void => {
      this.operations = this.operations.then(() => this.reloadSafely())
    }
    /* v8 ignore start -- chokidar surfaces OS watcher failures that have no deterministic test trigger */
    const reportWatcherError = (error: unknown): void => {
      if (this.closed) return
      this.ctx.logger.warn('testagent-user: watcher error on %s', this.spec.userFile)
      this.ctx.logger.warn(error)
    }
    /* v8 ignore stop */
    watcher.on('all', (_event: string, path: string) => {
      if (basename(path) === filename) enqueueReload()
    })
    watcher.on('error', reportWatcherError)
    await new Promise<void>((resolve) => {
      watcher.once('ready', () => {
        enqueueReload()
        resolve()
      })
    })
  }
}

export default TestAgentUserService
