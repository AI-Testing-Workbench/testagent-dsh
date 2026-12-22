// test-workbench_change - new file
/** Sidebar launcher showing the enterprise TestAgent user and opening Settings. */
import { useCallback, useState } from 'react'
import { IconSettingsOutlineRegular, IconUserOutlineMedium, Menu } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TestAgentUserSnapshot } from '../types.ts'
import css from './TestAgentUserLauncher.module.css'

/** Injected share of the enterprise user launcher. */
export interface TestAgentUserLauncherInjected {
  hooks: {
    user: HostObservable<TestAgentUserSnapshot>
  }
}

/** Composed sidebar launcher props. */
export type TestAgentUserLauncherProps = PropsRuntime<'settings.launcher'>
  & PropsLocale<'testAgentUser'>
  & InjectFace<TestAgentUserLauncherInjected>

/**
 * Render the signed-in enterprise user in the sidebar footer and open Settings from its menu.
 * @param props - sidebar geometry, settings action, copy and the shared user snapshot hook.
 * @returns the enterprise user launcher.
 */
export function TestAgentUserLauncher({ wide, settingsShortcut, openSettings, useUser, t }: TestAgentUserLauncherProps) {
  const user = useUser(state => state.user)
  const [open, setOpen] = useState(false)
  const signedIn = user !== null
  const closeMenu = useCallback((): void => { setOpen(false) }, [])
  const selectMenuItem = useCallback((): void => {
    setOpen(false)
    openSettings()
  }, [openSettings])
  const initial = user?.userName?.trim().slice(0, 1).toUpperCase()
  return <div className={css.root} data-inset={signedIn && wide}>
    <Menu open={open} side="top" portal autoFocus className={css.anchor}
      anchor={<button type="button" className={css.trigger} data-collapsed={!wide} data-signed-out={!signedIn}
        aria-label={t('menu')} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setOpen(value => !value) }}>
        <span className={css.avatar}>{initial === undefined || initial === '' ? <IconUserOutlineMedium size={16} /> : initial}</span>
        {wide && <span className={css.label}>{signedIn ? user.userName ?? t('signedOut') : t('signedOut')}</span>}
      </button>}
      items={[
        ...(user === null
          ? [{ type: 'label' as const, id: 'identity', text: t('signedOut') }]
          : [
            { type: 'label' as const, id: 'identity', text: user.userName ?? t('signedOut') },
            ...(user.pathName === undefined ? [] : [{ type: 'label' as const, id: 'organization', text: user.pathName }]),
          ]),
        { type: 'separator' as const, id: 'separator' },
        { id: 'settings', label: t('settings'), icon: <IconSettingsOutlineRegular size={14} />,
          ...(settingsShortcut === undefined ? {} : { shortcut: settingsShortcut }) },
      ]}
      onClose={closeMenu}
      onSelect={selectMenuItem} />
  </div>
}
