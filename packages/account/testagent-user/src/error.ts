// test-workbench_change - new file
/** Structured failures for the enterprise TestAgent user login and storage. */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** Stable failure classifications raised by this package. */
export type TestAgentUserErrorCode =
  | 'TESTAGENT_USER_CONFIG_INVALID'
  | 'TESTAGENT_USER_FILE_INVALID'
  | 'TESTAGENT_USER_LOGIN_TIMEOUT'
  | 'TESTAGENT_USER_LOGIN_CANCELLED'
  | 'TESTAGENT_USER_LOGIN_RESPONSE_INVALID'
  | 'TESTAGENT_USER_REQUIRED'

/** Error carrying one stable TestAgent user failure code. */
export class TestAgentUserError extends HarnessError {
  /** Stable failure classification owned by this package. */
  declare readonly code: TestAgentUserErrorCode
}
