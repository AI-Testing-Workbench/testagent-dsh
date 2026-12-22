// test-workbench_change - new file
/** Environment variable mapping for the signed-in TestAgent user. */

import { normalizeUserFields, type TestAgentUser } from './types.ts'

/** Environment variables owned by the TestAgent user plugin. */
export const TEST_AGENT_USER_ENV = {
  userId: 'TESTAGENT_USER_ID',
  userName: 'TESTAGENT_USER_NAME',
  sapId: 'TESTAGENT_SAP_ID',
  openId: 'TESTAGENT_OPEN_ID',
  originPathId: 'TESTAGENT_ORIGIN_PATH_ID',
  pathName: 'TESTAGENT_PATH_NAME',
  token: 'TESTAGENT_USER_TOKEN',
} as const

/** One environment variable key owned by the user plugin. */
export type TestAgentUserEnvKey = (typeof TEST_AGENT_USER_ENV)[keyof typeof TEST_AGENT_USER_ENV]

/** All environment variable names owned by the plugin. */
export const TEST_AGENT_USER_ENV_KEYS: readonly TestAgentUserEnvKey[] = Object.values(TEST_AGENT_USER_ENV)

/**
 * Read user fields supplied through the process environment.
 * @param env - environment snapshot to read.
 * @returns normalized fields present in the environment; absent fields are omitted.
 */
export function readTestAgentUserEnv(env: NodeJS.ProcessEnv = process.env): TestAgentUser {
  const raw: Record<string, string> = {}
  for (const [field, key] of Object.entries(TEST_AGENT_USER_ENV) as [keyof typeof TEST_AGENT_USER_ENV, string][]) {
    const value = env[key]
    if (typeof value === 'string' && value.length > 0) raw[field] = value
  }
  return normalizeUserFields(raw)
}

/**
 * Compute the environment variables that represent one user.
 * @param user - user to project, or undefined to clear every owned variable.
 * @returns environment entries to set; absent user fields map to an undefined tombstone.
 */
export function testAgentUserEnvEntries(user: TestAgentUser | undefined): Record<TestAgentUserEnvKey, string | undefined> {
  const entries = {} as Record<TestAgentUserEnvKey, string | undefined>
  for (const [field, key] of Object.entries(TEST_AGENT_USER_ENV) as [keyof typeof TEST_AGENT_USER_ENV, TestAgentUserEnvKey][]) {
    const value = user?.[field]
    entries[key] = value !== undefined && value.length > 0 ? value : undefined
  }
  return entries
}

/**
 * Replace the plugin-owned TestAgent variables in the process environment.
 * @param target - environment map to mutate.
 * @param user - current user, or undefined to clear all owned variables.
 */
export function applyTestAgentUserEnv(target: NodeJS.ProcessEnv, user: TestAgentUser | undefined): void {
  for (const [key, value] of Object.entries(testAgentUserEnvEntries(user)) as [TestAgentUserEnvKey, string | undefined][]) {
    if (value === undefined) Reflect.deleteProperty(target, key)
    else target[key] = value
  }
}
