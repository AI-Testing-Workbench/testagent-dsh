// test-workbench_change - new file
/** Mount the enterprise TestAgent user Remote and register the shared identity surfaces. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-testagent-user/remote'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { TestAgentUserSnapshot } from '../types.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import { TestAgentUserLauncher } from './TestAgentUserLauncher.tsx'
import { TestAgentUserSection } from './TestAgentUserSection.tsx'

/** Services required before mounting the Remote contribution. */
export const inject = ['remote', 'slots', 'locale']

/**
 * Mount the `testAgentUser` Remote and the sidebar and settings identity surfaces for one plugin lifetime.
 * @param ctx - Client root context.
 * @param contribution - generated `testAgentUser` Remote definitions.
 * @returns the disposer that withdraws the UI, then the Remote.
 */
export async function mountTestAgentUser(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const disposeRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.testAgentUser', ...inject.slice(1)], registerUi)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await disposeRemote()
    throw error
  }
  return async () => {
    await ui.dispose()
    await disposeRemote()
  }
}

function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh, ja, es, fr, de, ru, pt }), 'testagent-user-ui: dictionaries')
  const t = ctx.locale.bind(NS)
  const store: SnapshotStore<TestAgentUserSnapshot> = createSnapshotStore({ user: null })
  const stream = ctx.remote.$stream<TestAgentUserSnapshot>({
    name: 'testAgentUser',
    open: signal => ctx.remote.testAgentUser.watch(signal),
    ended: () => new Error('testAgentUser stream ended'),
    carrierFailed: () => undefined,
  })
  ctx.effect(() => () => stream.dispose(), 'testagent-user-ui: user stream')
  void (async () => {
    for await (const frame of stream) {
      store.set(frame.value)
      frame.accept()
    }
  })().catch(() => undefined)
  const injected = (): { hooks: { user: SnapshotStore<TestAgentUserSnapshot> } } => ({ hooks: { user: store } })
  ctx.effect(() => ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher', locale: NS, priority: -1, inject: injected,
  }, TestAgentUserLauncher)), 'testagent-user-ui: launcher')
  ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'account', order: -10, label: () => t('accountTitle'),
    locale: NS, priority: -1, inject: injected,
  }, TestAgentUserSection)), 'testagent-user-ui: account section')
}
