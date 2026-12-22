// test-workbench_change - new file
import { describe, expect, it } from 'vitest'
import {
  applyTestAgentUserEnv,
  readTestAgentUserEnv,
  TEST_AGENT_USER_ENV_KEYS,
  testAgentUserEnvEntries,
} from '../src/env.ts'

describe('TestAgent user environment mapping', () => {
  it('reads only present user variables', () => {
    expect(readTestAgentUserEnv({
      TESTAGENT_USER_ID: 'E1',
      TESTAGENT_USER_NAME: 'Alice',
      TESTAGENT_SAP_ID: 'S1',
      TESTAGENT_USER_TOKEN: 'token',
    })).toEqual({
      userId: 'E1', employeeId: 'E1', userName: 'Alice', sapId: 'S1', token: 'token',
    })
  })

  it('sets and clears every owned variable', () => {
    const target: NodeJS.ProcessEnv = { KEEP: '1', TESTAGENT_USER_ID: 'old' }
    applyTestAgentUserEnv(target, {
      userId: 'E1', userName: 'Alice', sapId: 'S1', openId: 'O1',
      originPathId: 'P1', pathName: 'Root/Team', token: 'token',
    })
    expect(target).toMatchObject({
      KEEP: '1',
      TESTAGENT_USER_ID: 'E1',
      TESTAGENT_USER_NAME: 'Alice',
      TESTAGENT_SAP_ID: 'S1',
      TESTAGENT_OPEN_ID: 'O1',
      TESTAGENT_ORIGIN_PATH_ID: 'P1',
      TESTAGENT_PATH_NAME: 'Root/Team',
      TESTAGENT_USER_TOKEN: 'token',
    })
    applyTestAgentUserEnv(target, undefined)
    expect(target).toEqual({ KEEP: '1' })
    expect(Object.keys(testAgentUserEnvEntries(undefined))).toEqual([...TEST_AGENT_USER_ENV_KEYS])
  })
})
