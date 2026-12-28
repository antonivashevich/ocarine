import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import SecurityPage from './SecurityPage'

const mocks = vi.hoisted(() => ({
  adminFetch: vi.fn(),
  notify: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('./api', () => ({ adminFetch: mocks.adminFetch }))
vi.mock('react-admin', () => ({
  useTranslate: () => (k) => k,
  useNotify: () => mocks.notify,
  useLogout: () => mocks.logout,
}))
vi.mock('../common', () => ({
  Title: ({ subTitle }) => <span>{subTitle}</span>,
}))

describe('<SecurityPage />', () => {
  beforeEach(() => {
    mocks.adminFetch.mockReset()
    mocks.notify.mockReset()
    mocks.logout.mockReset()
  })

  it('keeps recovery codes visible until the owner continues without logging out', async () => {
    const onContinue = vi.fn()
    let enabled = false
    mocks.adminFetch.mockImplementation(async (path) => {
      if (path.endsWith('/sessions')) return []
      if (path.endsWith('/setup'))
        return { secret: 'KEY', uri: 'otpauth://totp/test?secret=KEY' }
      if (path.endsWith('/enable')) {
        enabled = true
        return {
          recoveryCodes: ['backup-code'],
          subsonicSalt: 'salt',
          subsonicToken: 'media-token',
        }
      }
      return { enabled, setupRequired: !enabled }
    })
    localStorage.setItem('twoFactorSetupRequired', 'true')
    render(<SecurityPage enrollment onContinue={onContinue} />)
    fireEvent.click(await screen.findByText('ocarine.security.startSetup'))
    fireEvent.change(
      await screen.findByLabelText('ocarine.security.verificationCode'),
      { target: { value: '123456' } },
    )
    fireEvent.click(screen.getByText('ocarine.security.confirmEnable'))
    expect(await screen.findByText('backup-code')).toBeVisible()
    expect(onContinue).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('ocarine.security.continue'))
    expect(onContinue).toHaveBeenCalledOnce()
    expect(mocks.logout).not.toHaveBeenCalled()
    expect(localStorage.getItem('subsonic-token')).toBe('media-token')
    expect(localStorage.getItem('subsonic-salt')).toBe('salt')
    expect(localStorage.getItem('twoFactorSetupRequired')).toBe('false')
    localStorage.clear()
  })

  it('shows a scannable setup option and removes the key on cancel', async () => {
    mocks.adminFetch.mockImplementation(async (path) => {
      if (path.endsWith('/setup')) {
        return { secret: 'TESTKEY', uri: 'otpauth://totp/test?secret=TESTKEY' }
      }
      return path.endsWith('/sessions') ? [] : { enabled: false }
    })
    render(<SecurityPage enrollment />)
    fireEvent.click(await screen.findByText('ocarine.security.startSetup'))
    const qr = await screen.findByRole('img', {
      name: 'ocarine.security.qrLabel',
    })
    expect(qr.querySelector('path')).toBeInTheDocument()
    expect(qr.outerHTML).not.toContain('TESTKEY')
    fireEvent.click(screen.getByText('ocarine.security.manualSetup'))
    expect(screen.getByText('TESTKEY')).toBeVisible()
    fireEvent.click(screen.getByText('ra.action.cancel'))
    expect(qr).not.toBeInTheDocument()
    expect(screen.queryByText('TESTKEY')).not.toBeInTheDocument()
  })

  it('shows privileged 2FA banner, lists sessions, and revokes a session', async () => {
    mocks.adminFetch.mockImplementation((path) => {
      if (path === '/api/security/2fa') {
        return Promise.resolve({
          enabled: false,
          required: true,
          setupRequired: true,
          recoveryCodesRemaining: 0,
        })
      }
      if (path === '/api/security/sessions') {
        return Promise.resolve([
          {
            id: 's1',
            label: 'MacBook Chrome',
            authMethod: 'password',
            ip: '127.0.0.1',
            lastSeenAt: '2026-12-27T12:00:00Z',
            current: false,
          },
        ])
      }
      return Promise.resolve({ revoked: true })
    })

    render(<SecurityPage />)

    expect(
      await screen.findByText('ocarine.security.privilegedBanner'),
    ).toBeInTheDocument()
    expect(screen.getByText('MacBook Chrome')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'ocarine.security.revoke' }),
    )
    await waitFor(() => {
      expect(mocks.adminFetch).toHaveBeenCalledWith(
        '/api/security/sessions/s1',
        { method: 'DELETE' },
      )
    })
  })
})
