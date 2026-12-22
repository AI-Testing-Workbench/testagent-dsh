// test-workbench_change - new file
/** Read and write the shared external-user.json file. */

import { readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { TestAgentUserError } from './error.ts'
import { validateTestAgentUser, type TestAgentUser } from './types.ts'

/** Directory under the user's data home that stores TestAgent user data. */
export const TESTAGENT_DATA_DIRECTORY = 'testagent'

/** File name shared by the Workbench, CLI, and DSH login implementations. */
export const EXTERNAL_USER_FILENAME = 'external-user.json'

/** Result of reading external-user.json. */
export type ExternalUserFileRead =
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid'; readonly reason: string }
  | { readonly kind: 'valid'; readonly user: TestAgentUser }

/**
 * Resolve the shared external-user.json path.
 * @param env - environment consulted for XDG_DATA_HOME.
 * @param home - home directory used when XDG_DATA_HOME is unset.
 * @returns the absolute path `$XDG_DATA_HOME/testagent/external-user.json`.
 */
export function defaultExternalUserFile(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  const dataHome = env.XDG_DATA_HOME !== undefined && env.XDG_DATA_HOME.trim().length > 0
    ? env.XDG_DATA_HOME
    : join(home, '.local', 'share')
  return resolve(dataHome, TESTAGENT_DATA_DIRECTORY, EXTERNAL_USER_FILENAME)
}

/**
 * Read and validate external-user.json without exposing its token in diagnostics.
 * @param filename - absolute user file path.
 * @returns the parsed user, or why the file is absent or invalid.
 */
export async function readExternalUserFile(filename: string): Promise<ExternalUserFileRead> {
  let text: string
  try {
    text = await readFile(filename, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'missing' }
    return { kind: 'invalid', reason: 'the file could not be read' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { kind: 'invalid', reason: 'the file is not valid JSON' }
  }
  const user = validateTestAgentUser(parsed)
  if (user === undefined) {
    return { kind: 'invalid', reason: 'requires non-empty token, sapId, userId and userName fields' }
  }
  return { kind: 'valid', user }
}

/**
 * Atomically persist the normalized user with owner-only permissions.
 * @param filename - absolute user file path.
 * @param raw - user fields to normalize and store.
 * @returns the normalized user persisted to disk.
 * @throws HarnessError `TESTAGENT_USER_FILE_INVALID` when the user fields are incomplete.
 */
export async function writeExternalUserFile(filename: string, raw: unknown): Promise<TestAgentUser> {
  const user = validateTestAgentUser(raw)
  if (user === undefined) {
    throw new TestAgentUserError(
      'testagent-user: refusing to write incomplete user information to external-user.json',
      'TESTAGENT_USER_FILE_INVALID',
    )
  }
  await writeFileAtomic(filename, `${JSON.stringify(user, undefined, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
  return user
}

/**
 * Remove the shared user file when it exists.
 * @param filename - absolute user file path.
 */
export async function clearExternalUserFile(filename: string): Promise<void> {
  await rm(filename, { force: true })
}
