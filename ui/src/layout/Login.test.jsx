import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, it, beforeEach, vi } from 'vitest'
import { Provider } from 'react-redux'
import { createStore } from 'redux'
import { createMuiTheme } from '@material-ui/core/styles'
import Login from './Login'
import config from '../config'

const mocks = vi.hoisted(() => ({
  checkAuth: vi.fn(),
  login: vi.fn(() => Promise.resolve()),
  push: vi.fn(),
  replace: vi.fn(),
}))

vi.mock('react-admin', () => ({
  createMuiTheme: (theme) => theme,
  useCheckAuth: () => mocks.checkAuth,
  useLogin: () => mocks.login,
  useNotify: () => vi.fn(),
  useTranslate: () => (x) => x,
  useVersion: () => 1,
}))

vi.mock('react-router-dom', () => ({
  useHistory: () => ({ push: mocks.push, replace: mocks.replace }),
}))

vi.mock('../themes/useCurrentTheme', () => ({
  default: () => createMuiTheme({}),
}))

vi.mock('./Notification', () => ({
  default: () => <div />,
}))

const renderLogin = () =>
  render(
    <Provider store={createStore(() => ({}))}>
      <Login location={{}} />
    </Provider>,
  )

describe('<Login />', () => {
  beforeEach(() => {
    mocks.login.mockClear()
    mocks.checkAuth.mockReset()
    mocks.push.mockReset()
    mocks.replace.mockReset()
  })

  it('replaces the login page with the home page when already signed in', async () => {
    mocks.checkAuth.mockResolvedValue()

    renderLogin()

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/'))
    expect(mocks.checkAuth).toHaveBeenCalledWith({}, false)
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('links enabled providers under the configured base path', async () => {
    mocks.checkAuth.mockRejectedValue()
    const oldBase = config.baseURL
    config.baseURL = '/music'
    config.socialProviders = ['google', 'apple']
    try {
      renderLogin()
      for (const name of config.socialProviders) {
        expect(
          screen.getByRole('link', { name: 'ra.auth.sign_in_' + name }),
        ).toHaveAttribute('href', '/music/auth/' + name + '/start')
      }
    } finally {
      config.baseURL = oldBase
      delete config.socialProviders
    }
  })

  it('keeps required errors hidden when moving to registration but shows them on sign-in', () => {
    mocks.checkAuth.mockRejectedValue()
    config.emailRegistration = true
    try {
      renderLogin()
      const registration = screen.getByText('ra.auth.registration_start')
      fireEvent.mouseDown(registration)
      fireEvent.blur(screen.getByRole('textbox'))
      expect(screen.queryByText('ra.validation.required')).toBeNull()
      fireEvent.click(registration)
      fireEvent.click(screen.getByText('ra.auth.registration_back'))
      fireEvent.click(screen.getByText('ra.auth.continue'))
      expect(screen.getByText('ra.validation.required')).toBeInTheDocument()
    } finally {
      delete config.emailRegistration
    }
  })

  it('keeps the username when going back and only signs in on the password step', () => {
    mocks.checkAuth.mockRejectedValue()
    renderLogin()
    const next = () => fireEvent.click(screen.getByText('ra.auth.continue'))
    expect(screen.queryByLabelText('ra.auth.password')).toBeNull()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'alex' } })
    next()
    expect(screen.getByLabelText('ra.auth.password')).toHaveFocus()
    fireEvent.click(screen.getByText(/ra.auth.change_account/))
    expect(screen.getByRole('textbox')).toHaveValue('alex')
    next()
    fireEvent.click(screen.getByRole('button', { name: 'ra.auth.sign_in' }))
    expect(screen.getByText('ra.validation.required')).toBeInTheDocument()
    expect(mocks.login).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('ra.auth.password'), {
      target: { value: 'test password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'ra.auth.sign_in' }))
    expect(mocks.login).toHaveBeenCalledWith(
      { username: 'alex', password: 'test password' },
      '/',
    )
  })

  it('shows the sign-in transition until a rejected login returns to the form', async () => {
    mocks.checkAuth.mockRejectedValue()
    mocks.login.mockRejectedValueOnce(new Error('Invalid credentials'))
    renderLogin()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'alex' } })
    fireEvent.click(screen.getByText('ra.auth.continue'))
    const password = screen.getByLabelText('ra.auth.password')
    fireEvent.change(password, { target: { value: 'test password' } })
    fireEvent.click(screen.getByRole('button', { name: 'ra.auth.sign_in' }))
    expect(screen.getByRole('status')).toHaveAccessibleName('ra.auth.sign_in')
    expect(password).toBeDisabled()
    await waitFor(() => expect(password).toBeEnabled())
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('submits the password only with the code and signs in after activation', async () => {
    mocks.checkAuth.mockRejectedValue()
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true })
    vi.stubGlobal('fetch', request)
    config.emailRegistration = true
    try {
      renderLogin()
      fireEvent.click(screen.getByText('ra.auth.registration_start'))
      const set = (name, value) =>
        fireEvent.change(document.querySelector('input[name="' + name + '"]'), {
          target: { value },
        })
      set('email', 'User@example.org')
      fireEvent.click(screen.getByText('ra.auth.registration_send'))
      await screen.findByText('ra.auth.registration_activate')
      expect(request.mock.calls[0][0]).toBe('/auth/register/code')
      expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
        email: 'user@example.org',
      })
      const password = 'test password 123'
      set('password', password)
      set('confirmPassword', password)
      set('code', '000000')
      fireEvent.click(screen.getByText('ra.auth.registration_activate'))
      await screen.findByText('ra.auth.registration_invalid')
      expect(mocks.login).not.toHaveBeenCalled()
      set('code', '012345')
      fireEvent.click(screen.getByText('ra.auth.registration_activate'))
      await waitFor(() =>
        expect(mocks.login).toHaveBeenCalledWith(
          { username: 'user@example.org', password },
          '/',
        ),
      )
      expect(request.mock.calls[2][0]).toBe('/auth/register/verify')
      expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({
        email: 'user@example.org',
        password,
        code: '012345',
      })
    } finally {
      delete config.emailRegistration
      vi.unstubAllGlobals()
    }
  })

  it('shows the login form when the user is not signed in', async () => {
    mocks.checkAuth.mockRejectedValue()

    renderLogin()

    await waitFor(() => expect(mocks.checkAuth).toHaveBeenCalledWith({}, false))
    expect(screen.queryByText('ra.auth.registration_start')).toBeNull()
    expect(screen.queryByText('ra.auth.sign_in_google')).toBeNull()
    expect(screen.queryByText('ra.auth.sign_in_apple')).toBeNull()
    expect(screen.getByText('ra.auth.continue')).toBeInTheDocument()
    expect(mocks.replace).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('masks password fields and omits upstream telemetry copy on first-time setup', () => {
    mocks.checkAuth.mockRejectedValue()
    config.firstTime = true
    try {
      renderLogin()
      expect(screen.getByLabelText('ra.auth.password')).toHaveAttribute(
        'type',
        'password',
      )
      expect(screen.getByLabelText('ra.auth.confirmPassword')).toHaveAttribute(
        'type',
        'password',
      )
      expect(screen.queryByText(/insightsCollectionNote/)).toBeNull()
    } finally {
      config.firstTime = false
    }
  })
})
