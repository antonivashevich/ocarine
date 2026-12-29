import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdminPage from './AdminPage'

const mocks = vi.hoisted(() => ({
  adminFetch: vi.fn(),
  notify: vi.fn(),
  permissions: 'admin',
}))

vi.mock('./api', () => ({ adminFetch: mocks.adminFetch }))
vi.mock('react-admin', () => ({
  useTranslate: () => (k) => k,
  useNotify: () => mocks.notify,
  usePermissions: () => ({ permissions: mocks.permissions }),
}))
vi.mock('../common', () => ({
  Title: ({ subTitle }) => <span>{subTitle}</span>,
}))

describe('<AdminPage />', () => {
  beforeEach(() => {
    mocks.adminFetch.mockReset()
    mocks.notify.mockReset()
    mocks.permissions = 'admin'
  })

  it('denies access to non-admin users', () => {
    mocks.permissions = 'regular'
    render(<AdminPage />)
    expect(screen.getByText('ocarine.admin.denied')).toBeInTheDocument()
    expect(mocks.adminFetch).not.toHaveBeenCalled()
  })

  it('renders mount outage warning and saves access settings', async () => {
    mocks.adminFetch.mockImplementation((path, opts) => {
      if (path === '/api/admin/overview') {
        return Promise.resolve({
          totalUsers: 2,
          privilegedUsers: 1,
          privilegedWith2FA: 1,
          songs: 739,
          albums: 60,
          artists: 25,
          missingSongs: 0,
          activeSessions: 1,
          auditEvents: 5,
          uptimeSeconds: 120,
          goVersion: 'go1.25',
          memoryAllocBytes: 1024,
          memorySysBytes: 4096,
          usersByRole: { owner: 1, user: 1 },
          libraries: [
            {
              id: 1,
              name: 'NAS Music',
              path: '/music',
              status: 'empty_suspected_unmount',
              error: 'library root is empty',
            },
          ],
        })
      }
      if (path === '/api/admin/auth-settings' && !opts?.method) {
        return Promise.resolve({
          emailRegistrationConfigured: true,
          emailRegistrationEnabled: true,
          registrationPaused: false,
          googleConfigured: true,
          googleRegistrationConfigured: true,
          googleEnabled: true,
          appleConfigured: false,
          appleEnabled: false,
          requirePrivileged2FA: true,
          botProtectionEnabled: true,
          maxSessionsPerUser: 10,
        })
      }
      if (path === '/api/admin/auth-settings' && opts?.method === 'PUT') {
        return Promise.resolve(JSON.parse(opts.body))
      }
      return Promise.resolve({})
    })

    render(<AdminPage />)
    expect(
      await screen.findByText(
        'ocarine.admin.mountStatus.empty_suspected_unmount',
      ),
    ).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('tab', { name: 'ocarine.admin.tabs.access' }),
    )
    const toggle = await screen.findByLabelText(
      /ocarine.admin.emailRegistration/,
    )
    expect(screen.getAllByText('ocarine.admin.signupOpen')).toHaveLength(2)
    fireEvent.click(toggle)
    expect(screen.getAllByText('ocarine.admin.signupOpen')).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('ocarine.admin.pauseRegistration'))
    expect(screen.getAllByText('ocarine.admin.signupClosed')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'ra.action.save' }))

    await waitFor(() => {
      expect(mocks.adminFetch).toHaveBeenCalledWith(
        '/api/admin/auth-settings',
        expect.objectContaining({
          method: 'PUT',
          body: expect.stringContaining('"registrationPaused":true'),
        }),
      )
    })
  })
})
