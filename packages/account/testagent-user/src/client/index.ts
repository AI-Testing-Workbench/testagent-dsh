// test-workbench_change - new file
/** Browser half: display the signed-in enterprise TestAgent user across the DSH client. */
import type { Context } from '@deepseek-ai/cordis'
import remote from '@deepseek-ai/dsh-testagent-user/remote'
import { mountTestAgentUser } from './mount.ts'

export { inject } from './mount.ts'
export type { TestAgentUserLauncherInjected, TestAgentUserLauncherProps } from './TestAgentUserLauncher.tsx'
export type { TestAgentUserSectionInjected, TestAgentUserSectionProps } from './TestAgentUserSection.tsx'
export type { TestAgentUserLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Enterprise TestAgent user launcher and account page copy. */
    testAgentUser: import('./locales.ts').TestAgentUserLocaleKey
  }
}

/**
 * Mount the enterprise user surfaces and their Remote methods.
 * @param ctx - browser plugin context.
 * @returns disposer joining the UI and Remote withdrawal.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  return await mountTestAgentUser(ctx, remote)
}
