// test-workbench_change - new file
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearExternalUserFile,
  defaultExternalUserFile,
  readExternalUserFile,
  writeExternalUserFile,
} from '../src/store.ts'
import { normalizeTestAgentUser, validateTestAgentUser } from '../src/types.ts'

const dirs: string[] = []
afterEach(async () => {
  while (dirs.length > 0) await rm(dirs.pop()!, { recursive: true, force: true })
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-testagent-user-'))
  dirs.push(dir)
  return dir
}

const VALID_USER = {
  employeeId: 'E12345',
  userName: '测试用户',
  sapId: 'SAP001',
  openId: 'OPEN001',
  originPathId: 'PATH001',
  pathName: '总部/技术部',
  token: 'secret-token-value',
}

describe('external-user.json path and normalization', () => {
  it('uses XDG_DATA_HOME when set and falls back to ~/.local/share', () => {
    expect(defaultExternalUserFile({ XDG_DATA_HOME: '/data/root' }, '/home/user'))
      .toBe('/data/root/testagent/external-user.json')
    expect(defaultExternalUserFile({ XDG_DATA_HOME: '   ' }, '/home/user'))
      .toBe('/home/user/.local/share/testagent/external-user.json')
    expect(defaultExternalUserFile({}, '/home/user'))
      .toBe('/home/user/.local/share/testagent/external-user.json')
  })

  it('normalizes the employeeId and userId aliases and rejects incomplete users', () => {
    expect(normalizeTestAgentUser({ employeeId: 'E1', userName: 'Alice', token: 't', sapId: 'S' })).toMatchObject({
      userId: 'E1', employeeId: 'E1', userName: 'Alice', token: 't', sapId: 'S',
    })
    expect(validateTestAgentUser({ employeeId: 'E1', userName: 'Alice', token: 't', sapId: 'S' })).toBeDefined()
    expect(validateTestAgentUser({ employeeId: 'E1', userName: 'Alice', sapId: 'S' })).toBeUndefined()
    expect(validateTestAgentUser({ employeeId: 'E1', userName: 'Alice', token: 't' })).toBeUndefined()
    expect(validateTestAgentUser({ employeeId: 'E1', token: 't', sapId: 'S' })).toBeUndefined()
    expect(validateTestAgentUser('not-an-object')).toBeUndefined()
  })
})

describe('external-user.json read/write', () => {
  it('writes an atomic owner-only file and reads the normalized user back', async () => {
    const dir = await tempDir()
    const file = join(dir, 'testagent', 'external-user.json')
    const saved = await writeExternalUserFile(file, { ...VALID_USER, unknownField: 'ignored' })
    expect(saved.userId).toBe('E12345')
    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject(VALID_USER)
    expect(JSON.parse(await readFile(file, 'utf8'))).not.toHaveProperty('unknownField')
    if (process.platform !== 'win32') {
      expect((await stat(file)).mode & 0o777).toBe(0o600)
    }
    const read = await readExternalUserFile(file)
    expect(read.kind).toBe('valid')
    if (read.kind === 'valid') expect(read.user).toMatchObject(VALID_USER)
  })

  it('reports missing, malformed, and incomplete files without exposing secrets', async () => {
    const dir = await tempDir()
    const missing = join(dir, 'missing.json')
    expect(await readExternalUserFile(missing)).toEqual({ kind: 'missing' })
    expect(await readExternalUserFile(dir)).toEqual({ kind: 'invalid', reason: 'the file could not be read' })

    const malformed = join(dir, 'malformed.json')
    await writeFile(malformed, '{')
    expect(await readExternalUserFile(malformed)).toEqual({ kind: 'invalid', reason: 'the file is not valid JSON' })

    const incomplete = join(dir, 'incomplete.json')
    await writeFile(incomplete, JSON.stringify({ token: 'secret-token-value' }))
    const read = await readExternalUserFile(incomplete)
    expect(read.kind).toBe('invalid')
    if (read.kind === 'invalid') expect(read.reason).toContain('token')
    expect(JSON.stringify(read)).not.toContain('secret-token-value')
  })

  it('refuses to write incomplete user fields and clears the file on logout', async () => {
    const dir = await tempDir()
    const file = join(dir, 'external-user.json')
    await expect(writeExternalUserFile(file, { userName: 'Alice' }))
      .rejects.toMatchObject({ code: 'TESTAGENT_USER_FILE_INVALID' })
    await writeExternalUserFile(file, VALID_USER)
    await clearExternalUserFile(file)
    expect(await readExternalUserFile(file)).toEqual({ kind: 'missing' })
  })
})
