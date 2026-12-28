import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, beforeEach, vi } from 'vitest'
import { Provider } from 'react-redux'
import { createStore, combineReducers } from 'redux'
import { activityReducer } from '../reducers'
import AppBar from './AppBar'
import config from '../config'

let store

const mocks = vi.hoisted(() => ({ resources: [], permissions: 'admin' }))

vi.mock('react-admin', () => ({
  AppBar: ({ userMenu }) => <div data-testid="appbar">{userMenu}</div>,
  MenuItemLink: ({ primaryText, to }) => <a href={to}>{primaryText}</a>,
  useNotify: () => vi.fn(),
  useTranslate: () => (x) => x,
  usePermissions: () => ({ permissions: mocks.permissions }),
  getResources: () => mocks.resources,
}))

vi.mock('./NowPlayingPanel', () => ({
  default: () => <div data-testid="now-playing-panel" />,
}))
vi.mock('./ActivityPanel', () => ({
  default: () => <div data-testid="activity-panel" />,
}))
vi.mock('./PersonalMenu', () => ({
  default: () => <div />,
}))
vi.mock('./UserMenu', () => ({
  default: ({ children }) => <div>{children}</div>,
}))
vi.mock('../dialogs/Dialogs', () => ({
  Dialogs: () => <div />,
}))
vi.mock('../dialogs', () => ({
  AboutDialog: () => <div />,
  QuickConnectDialog: () => <div />,
}))

describe('<AppBar />', () => {
  beforeEach(() => {
    config.restrictedAdmin = false
    config.devActivityPanel = true
    config.enableNowPlaying = true
    config.enableQuickConnect = false
    mocks.permissions = 'admin'
    mocks.resources = []
    store = createStore(combineReducers({ activity: activityReducer }), {
      activity: { nowPlayingCount: 0 },
    })
  })

  it.each([true, false])(
    'matches user management links to proxy restrictions (%s)',
    (restricted) => {
      config.restrictedAdmin = restricted
      mocks.resources = [
        { name: 'user', hasList: true, options: { subMenu: 'settings' } },
      ]
      render(
        <Provider store={store}>
          <AppBar />
        </Provider>,
      )
      for (const label of ['resources.user.name', 'ocarine.admin.title']) {
        expect(screen.queryByText(label) !== null).toBe(!restricted)
      }
    },
  )

  it('keeps the personal profile link for a listener on the public proxy', () => {
    config.restrictedAdmin = true
    mocks.permissions = 'user'
    mocks.resources = [{ name: 'user', options: { subMenu: 'settings' } }]
    localStorage.setItem('userId', 'listener')
    try {
      render(
        <Provider store={store}>
          <AppBar />
        </Provider>,
      )
      expect(screen.getByText('resources.user.name')).toHaveAttribute(
        'href',
        '/user/listener',
      )
    } finally {
      localStorage.removeItem('userId')
    }
  })

  it('renders NowPlayingPanel when enabled', () => {
    render(
      <Provider store={store}>
        <AppBar />
      </Provider>,
    )
    expect(screen.getByTestId('now-playing-panel')).toBeInTheDocument()
  })

  it('hides NowPlayingPanel when disabled', () => {
    config.enableNowPlaying = false
    render(
      <Provider store={store}>
        <AppBar />
      </Provider>,
    )
    expect(screen.queryByTestId('now-playing-panel')).toBeNull()
  })

  it('shows the Quick Connect menu item when enabled', () => {
    config.enableQuickConnect = true
    render(
      <Provider store={store}>
        <AppBar />
      </Provider>,
    )
    expect(screen.queryAllByText('menu.quickConnect.name')).not.toHaveLength(0)
  })

  it('hides the Quick Connect menu item when disabled', () => {
    render(
      <Provider store={store}>
        <AppBar />
      </Provider>,
    )
    expect(screen.queryAllByText('menu.quickConnect.name')).toHaveLength(0)
    expect(screen.queryAllByText('menu.about')).not.toHaveLength(0)
  })

  it('uses the resource label for settings items when set', () => {
    mocks.resources = [
      {
        name: 'player',
        hasList: true,
        options: { subMenu: 'settings', label: 'resources.player.menuName' },
      },
      { name: 'transcoding', hasList: true, options: { subMenu: 'settings' } },
    ]
    render(
      <Provider store={store}>
        <AppBar />
      </Provider>,
    )
    expect(screen.getByText('resources.player.menuName')).toBeInTheDocument()
    expect(screen.getByText('resources.transcoding.name')).toBeInTheDocument()
  })
})
