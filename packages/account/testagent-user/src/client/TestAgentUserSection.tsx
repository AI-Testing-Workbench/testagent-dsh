// test-workbench_change - new file
/** Settings account section showing the signed-in enterprise TestAgent user. */
import { IconUserOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TestAgentUserSnapshot } from '../types.ts'
import type { TestAgentUserLocaleKey } from './locales.ts'
import css from './TestAgentUserSection.module.css'

/** Injected share of the enterprise user settings section. */
export interface TestAgentUserSectionInjected {
  hooks: {
    user: HostObservable<TestAgentUserSnapshot>
  }
}

/** Composed enterprise user settings section props. */
export type TestAgentUserSectionProps = PropsRuntime<'settings.section'>
  & PropsLocale<'testAgentUser'>
  & InjectFace<TestAgentUserSectionInjected>

/**
 * Render the enterprise identity fields shared by the sidebar launcher and settings page.
 * @param props - settings section context, copy and the shared user snapshot hook.
 * @returns the enterprise account section.
 */
export function TestAgentUserSection({ useUser, t }: TestAgentUserSectionProps) {
  const user = useUser(state => state.user)
  if (user === null) {
    return <section className={css.section} aria-label={t('accountTitle')}>
      <div className={css.card}>
        <div className={css.identity}>
          <span className={css.avatar}><IconUserOutlineMedium size={16} /></span>
          <span className={css.unavailable}>{t('userUnavailable')}</span>
        </div>
      </div>
    </section>
  }
  const initial = user.userName?.trim().slice(0, 1).toUpperCase()
  const rows: ReadonlyArray<{ readonly key: TestAgentUserLocaleKey; readonly value: string | undefined }> = [
    { key: 'name', value: user.userName },
    { key: 'employeeId', value: user.employeeId },
    { key: 'userId', value: user.userId },
    { key: 'sapId', value: user.sapId },
    { key: 'pathName', value: user.pathName },
    { key: 'originPathId', value: user.originPathId },
    { key: 'openId', value: user.openId },
  ]
  const visibleRows = rows.filter((row): row is { readonly key: TestAgentUserLocaleKey; readonly value: string } =>
    row.value !== undefined && row.value.length > 0)
  return <section className={css.section} aria-label={t('accountTitle')}>
    <div className={css.card}>
      <div className={css.identity}>
        <span className={css.avatar}>{initial === undefined || initial === '' ? <IconUserOutlineMedium size={16} /> : initial}</span>
        <div className={css.identityCopy}>
          <span className={css.name}>{user.userName}</span>
          {user.pathName !== undefined && user.pathName.length > 0 && <span className={css.secondary}>{user.pathName}</span>}
        </div>
      </div>
    </div>
    {visibleRows.length > 0 && <div className={css.card}>
      {visibleRows.map(row => <div className={css.row} key={row.key}>
        <span className={css.rowLabel}>{t(row.key)}</span>
        <span className={css.rowValue}>{row.value}</span>
      </div>)}
    </div>}
  </section>
}
