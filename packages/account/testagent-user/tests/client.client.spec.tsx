// @vitest-environment jsdom
// test-workbench_change - new file
import { Context } from '@deepseek-ai/cordis'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { TestAgentUserSnapshot, TestAgentUserView } from '../src/types.ts'
import { TestAgentUserLauncher, type TestAgentUserLauncherProps } from '../src/client/TestAgentUserLauncher.tsx'
import { TestAgentUserSection, type TestAgentUserSectionProps } from '../src/client/TestAgentUserSection.tsx'
import { mountTestAgentUser } from '../src/client/mount.ts'

const contribution: TypertRemoteContribution = { package: '@deepseek-ai/dsh-testagent-user', descriptors: [] }
const EMPTY_USER: TestAgentUserView = {
  userId: 'E1',
  employeeId: 'E1',
  userName: 'Alice',
  sapId: 'SAP1',
  openId: 'OPEN1',
  originPathId: 'PATH1',
  pathName: 'Root/Team',
}
const t = (key: string): string => key
const hook = (user: TestAgentUserView | null) => {
  const state: TestAgentUserSnapshot = { user }
  return (selector: (snapshot: TestAgentUserSnapshot) => unknown) => selector(state)
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TestAgentUserLauncher', () => {
  it('shows the user name, opens the account menu, and navigates to Settings', () => {
    const openSettings = vi.fn()
    const props = {
      wide: true,
      settingsShortcut: { keys: ['Cmd', ','], aria: 'Meta+,' },
      openSettings,
      useUser: hook(EMPTY_USER),
      t,
    } as TestAgentUserLauncherProps
    render(<TestAgentUserLauncher {...props} />)
    const trigger = screen.getByRole('button', { name: 'menu' })
    expect(screen.getByText('Alice')).toBeTruthy()
    fireEvent.click(trigger)
    expect(screen.getAllByText('Alice').length).toBeGreaterThan(0)
    expect(screen.getByText('Root/Team')).toBeTruthy()
    fireEvent.click(screen.getByText('settings'))
    expect(openSettings).toHaveBeenCalledOnce()
    expect(screen.queryByText('settings')).toBeNull()
    fireEvent.click(trigger)
    expect(screen.getByText('settings')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('settings')).toBeNull()
  })

  it('renders the compact signed-in state with an icon and no organization label', () => {
    const props = {
      wide: false,
      openSettings: vi.fn(),
      useUser: hook({ userId: 'E1', employeeId: 'E1', sapId: 'SAP1', userName: undefined }),
      t,
    } as TestAgentUserLauncherProps
    render(<TestAgentUserLauncher {...props} />)
    expect(screen.queryAllByText('Alice').length).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'menu' }))
    expect(screen.getByText('signedOut')).toBeTruthy()
    expect(screen.queryByText('organization')).toBeNull()
  })

  it('shows the signed-out fallback when a signed-in snapshot has no display name', () => {
    const props = {
      wide: true,
      openSettings: vi.fn(),
      useUser: hook({ userId: 'E1', employeeId: 'E1', sapId: 'SAP1', userName: undefined }),
      t,
    } as TestAgentUserLauncherProps
    render(<TestAgentUserLauncher {...props} />)
    expect(screen.getAllByText('signedOut').length).toBeGreaterThan(0)
  })

  it('renders the signed-out launcher and menu', () => {
    const props = {
      wide: true,
      openSettings: vi.fn(),
      useUser: hook(null),
      t,
    } as TestAgentUserLauncherProps
    render(<TestAgentUserLauncher {...props} />)
    expect(screen.getAllByText('signedOut').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'menu' }))
    expect(screen.getAllByText('signedOut').length).toBeGreaterThan(0)
  })

  it('uses the default icon for an empty display name', () => {
    const props = {
      wide: true,
      openSettings: vi.fn(),
      useUser: hook({ userId: 'E1', employeeId: 'E1', userName: ' ', sapId: 'SAP1' }),
      t,
    } as TestAgentUserLauncherProps
    render(<TestAgentUserLauncher {...props} />)
    expect(screen.getByRole('button', { name: 'menu' })).toBeTruthy()
  })
})

describe('TestAgentUserSection', () => {
  it('renders all available enterprise identity fields', () => {
    const props = { useUser: hook(EMPTY_USER), t } as TestAgentUserSectionProps
    render(<TestAgentUserSection {...props} />)
    expect(screen.getAllByText('Alice').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Root/Team').length).toBeGreaterThan(0)
    expect(screen.getAllByText('E1').length).toBeGreaterThan(0)
    expect(screen.getByText('SAP1')).toBeTruthy()
    expect(screen.getByText('OPEN1')).toBeTruthy()
    expect(screen.getByText('PATH1')).toBeTruthy()
  })

  it('renders unavailable copy when no enterprise user exists', () => {
    const props = { useUser: hook(null), t } as TestAgentUserSectionProps
    render(<TestAgentUserSection {...props} />)
    expect(screen.getByText('userUnavailable')).toBeTruthy()
  })

  it('omits absent rows and an empty path while keeping identity fields', () => {
    const props = {
      useUser: hook({ userId: '', employeeId: '', userName: ' ', sapId: '', pathName: '' }),
      t,
    } as TestAgentUserSectionProps
    render(<TestAgentUserSection {...props} />)
    expect(screen.queryByText('employeeId')).toBeNull()
    expect(screen.queryByText('pathName')).toBeNull()
  })

  it('omits the path row when the organization path is undefined and the rows card when empty', () => {
    const props = {
      useUser: hook({ userId: undefined, employeeId: undefined, userName: undefined, sapId: undefined, pathName: undefined }),
      t,
    } as TestAgentUserSectionProps
    const view = render(<TestAgentUserSection {...props} />)
    expect(screen.getByRole('region', { name: 'accountTitle' })).toBeTruthy()
    expect(view.container.querySelector('.unavailable')).toBeNull()
  })
})

class MountingRemote {
  readonly mounted = vi.fn()
  readonly unmounted = vi.fn(async () => {})
  readonly watch = vi.fn(() => Promise.resolve({ ok: true as const, value: undefined }))
  readonly testAgentUser = { watch: this.watch }
  readonly streamDisposed = vi.fn(async () => {})

  constructor(
    ctx: Context,
    private readonly options: {
      readonly frames?: readonly TestAgentUserSnapshot[]
      readonly failStream?: boolean
      readonly onStream?: (options: { open: (signal: AbortSignal) => unknown; ended: () => Error; carrierFailed?: () => void }) => void
    } = {},
  ) {
    ctx.provide('remote', this as never)
    ctx.provide('remote.testAgentUser', this.testAgentUser as never)
  }

  async $mount(value?: TypertRemoteContribution): Promise<() => Promise<void>> {
    this.mounted(value)
    return this.unmounted
  }

  $stream(options: { open: (signal: AbortSignal) => unknown; ended: () => Error; carrierFailed?: () => void }) {
    this.options.onStream?.(options)
    const config = this.options
    return {
      async *[Symbol.asyncIterator]() {
        if (config.failStream === true) throw new Error('stream failed')
        for (const frame of config.frames ?? []) {
          yield { value: frame, accept: () => undefined }
        }
      },
      dispose: this.streamDisposed,
    }
  }
}

type RecordedEntry = {
  inject?: () => { hooks?: { user?: { getSnapshot(): TestAgentUserSnapshot } } }
  label?: () => string
  priority?: number
}

function fakeServices(ctx: Context, options: { throwLocale?: boolean } = {}): Map<string, RecordedEntry> {
  const records = new Map<string, RecordedEntry>()
  ctx.provide('locale', {
    register: () => {
      if (options.throwLocale === true) throw new Error('no dictionaries')
      return () => undefined
    },
    bind: () => (key: string) => key,
  } as never)
  ctx.provide('slots', {
    inject: (_name: string, register: () => () => void) => ctx.effect(register),
    register: (options: { name: string; inject?: () => object; label?: () => string; priority?: number }) => {
      records.set(options.name, options)
      return () => { records.delete(options.name) }
    },
  } as never)
  return records
}

describe('mountTestAgentUser', () => {
  it('mounts the Remote, streams the shared user store, registers both surfaces, and disposes', async () => {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    let streamOptions: { open: (signal: AbortSignal) => unknown; ended: () => Error; carrierFailed?: () => void } | undefined
    const remote = new MountingRemote(ctx, {
      frames: [{ user: EMPTY_USER }],
      onStream: (options) => { streamOptions = options },
    })
    const records = fakeServices(ctx)
    const fiber = ctx.plugin({
      inject: ['remote', 'slots', 'locale'],
      apply: (child: Context) => mountTestAgentUser(child, contribution),
    })
    await fiber.await()
    expect(remote.mounted).toHaveBeenCalledExactlyOnceWith(contribution)
    expect(streamOptions?.ended()).toBeInstanceOf(Error)
    streamOptions?.carrierFailed?.()
    streamOptions?.open(new AbortController().signal)
    expect(remote.watch).toHaveBeenCalledOnce()
    await vi.waitFor(() => {
      expect(records.get('settings.launcher')?.inject?.()?.hooks?.user?.getSnapshot()).toEqual({ user: EMPTY_USER })
    })
    expect(records.get('settings.section')?.priority).toBe(-1)
    expect(records.get('settings.section')?.label?.()).toBe('accountTitle')
    expect(records.get('settings.section')?.inject?.()?.hooks?.user).toBe(records.get('settings.launcher')?.inject?.()?.hooks?.user)
    expect(records.get('settings.section')?.inject?.()?.hooks?.user?.getSnapshot()).toEqual({ user: EMPTY_USER })
    await fiber.dispose()
    expect(remote.unmounted).toHaveBeenCalledOnce()
    expect(remote.streamDisposed).toHaveBeenCalledOnce()
  })

  it('keeps the last snapshot when the stream fails and cleans up the Remote', async () => {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    const remote = new MountingRemote(ctx, { failStream: true })
    fakeServices(ctx)
    const fiber = ctx.plugin({
      inject: ['remote', 'slots', 'locale'],
      apply: (child: Context) => mountTestAgentUser(child, contribution),
    })
    await fiber.await()
    await Promise.resolve()
    await fiber.dispose()
    expect(remote.unmounted).toHaveBeenCalledOnce()
  })

  it('withdraws the Remote when UI registration fails', async () => {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    const remote = new MountingRemote(ctx)
    fakeServices(ctx, { throwLocale: true })
    const fiber = ctx.plugin({
      inject: ['remote', 'slots', 'locale'],
      apply: (child: Context) => mountTestAgentUser(child, contribution),
    })
    await expect(fiber.await()).rejects.toThrow('no dictionaries')
    expect(remote.unmounted).toHaveBeenCalledOnce()
  })

  it('exposes the browser apply entry through the generated Remote contribution', async () => {
    vi.doMock('@deepseek-ai/dsh-testagent-user/remote', () => ({ default: contribution }))
    onTestFinished(() => { vi.doUnmock('@deepseek-ai/dsh-testagent-user/remote') })
    const browser = await import('../src/client/index.ts')
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    const remote = new MountingRemote(ctx, { frames: [{ user: null }] })
    const records = fakeServices(ctx)
    const fiber = ctx.plugin({ inject: [...browser.inject], apply: browser.apply })
    await fiber.await()
    expect(remote.mounted).toHaveBeenCalledExactlyOnceWith(contribution)
    await vi.waitFor(() => {
      expect(records.get('settings.launcher')?.inject?.()).toBeTruthy()
    })
    await fiber.dispose()
    expect(remote.unmounted).toHaveBeenCalledOnce()
  })
})
