// test-workbench_change - new file
/** TestLLM request identity shared by model listing and chat calls. */
import { APP_IDENTITY } from '@deepseek-ai/dsh-llm'

/** User-Agent product token sent to the TestLLM gateway. */
export const TEST_LLM_USER_AGENT = `testagent/${APP_IDENTITY.version}`
