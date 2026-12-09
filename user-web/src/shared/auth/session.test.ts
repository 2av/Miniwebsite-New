import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthSession } from '@/shared/types/api'

function installBrowser(pathname = '/dashboard') {
  const store = new Map<string, string>()
  const assign = vi.fn()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  })
  vi.stubGlobal('window', {
    location: { pathname, assign },
    dispatchEvent: () => {},
  })
  return { assign }
}

function session(expiresAt: string): AuthSession {
  return {
    token: 'abc',
    refreshToken: 'refresh',
    role: 'CUSTOMER',
    email: 'asha@example.com',
    name: 'Asha',
    accessTokenExpiresAt: expiresAt,
  }
}

describe('logged-in session', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('keeps a current session and opens the dashboard', async () => {
    installBrowser()
    const auth = await import('./session')
    auth.setAuthSession(session(new Date(Date.now() + 60 * 60 * 1000).toISOString()))

    expect(auth.isAuthenticated()).toBe(true)
    expect(auth.getAuthToken()).toBe('abc')
    expect(auth.ensureValidSessionOrRedirect()).toBe(true)
    expect(auth.dashboardPathForRole('CUSTOMER')).toBe('/dashboard')
    expect(auth.dashboardTitleForRole('Field Sales Team', 'TEAM')).toBe('Field Sales Team Dashboard')
  })

  it('sends an expired session to login and clears it', async () => {
    const { assign } = installBrowser()
    const auth = await import('./session')
    auth.setAuthSession(session(new Date(Date.now() - 60 * 60 * 1000).toISOString()))

    expect(auth.ensureValidSessionOrRedirect()).toBe(false)
    expect(assign).toHaveBeenCalledWith('/login?session=expired')
    expect(auth.getAuthSession()).toBeNull()
  })

  it('sends a missing session to login as well', async () => {
    const { assign } = installBrowser('/referrals')
    const auth = await import('./session')

    expect(auth.ensureValidSessionOrRedirect()).toBe(false)
    expect(assign).toHaveBeenCalledWith('/login?session=expired')
  })
})
