import React from 'react'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import Home from './Home'
import { defaults, savePreferences } from '../pulse/session'
import provider from '../dataProvider'
import { PLAYER_ADD_TRACKS, PLAYER_PLAY_TRACKS } from '../actions'

const { dispatch, notify, current } = vi.hoisted(() => ({
  dispatch: vi.fn(),
  notify: vi.fn(),
  current: { trackId: 'one', paused: false },
}))
vi.mock('react-redux', () => ({
  useDispatch: () => dispatch,
  useSelector: (select) => select({ library: {}, player: { current } }),
}))
vi.mock('../dataProvider', () => ({
  default: { getList: vi.fn(), setCollected: vi.fn(), pulseMix: vi.fn() },
}))
vi.mock('react-admin', () => ({
  useAuthenticated: () => {},
  useVersion: () => 1,
  useTranslate: () => (key) => key,
  useNotify: () => notify,
  useRefresh: () => vi.fn(),
  useDataProvider: () => provider,
}))
vi.mock('../subsonic', () => ({
  default: { getCoverArtUrl: (record) => '/cover/' + record.id },
}))

const track = { id: 'one', title: 'First', artist: 'North', playCount: 2 }

async function openHome() {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  )
  const title = await screen.findByText('First')
  return within(title.closest('.oc-pick'))
}

describe('Home music cards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    provider.pulseMix.mockResolvedValue({ data: [track] })
    provider.getList.mockImplementation(async (resource, { filter }) => {
      if (resource === 'artist')
        return { data: [{ id: 'artist1', name: 'North', songCount: 2 }] }
      if (resource === 'album')
        return { data: [{ id: 'album1', name: 'Sea', albumArtist: 'North' }] }
      return { data: filter.collected ? [] : [track] }
    })
    provider.setCollected.mockResolvedValue({ data: {} })
  })

  it('requests filtered candidates for every home shelf and the daily mix', async () => {
    await openHome()
    expect(provider.getList.mock.calls.length).toBeGreaterThan(0)
    for (const [, params] of provider.getList.mock.calls) {
      expect(params.filter.recommended).toBe(true)
    }
  })

  it('updates both shelves when saving and removing without starting playback', async () => {
    const card = await openHome()
    fireEvent.click(card.getByLabelText('resources.collection.add'))
    await waitFor(() => expect(screen.getAllByText('First')).toHaveLength(2))
    expect(provider.setCollected).toHaveBeenCalledWith('one', true)
    fireEvent.click(screen.getAllByLabelText('resources.collection.remove')[1])
    await waitFor(() => expect(screen.queryByText('ocarine.saved')).toBeNull())
    expect(provider.setCollected).toHaveBeenLastCalledWith('one', false)
    expect(card.getByLabelText('resources.collection.add')).toBeEnabled()
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('keeps queue and collection actions independent after a failed save', async () => {
    provider.setCollected.mockRejectedValueOnce(new Error('offline'))
    const card = await openHome()
    fireEvent.click(card.getByLabelText('resources.collection.add'))
    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith('ra.page.error', 'warning'),
    )
    expect(card.getByLabelText('resources.collection.add')).toBeEnabled()
    expect(screen.queryByText('ocarine.saved')).toBeNull()
    fireEvent.click(card.getByLabelText('ocarine.add'))
    expect(dispatch).toHaveBeenCalledWith({
      type: PLAYER_ADD_TRACKS,
      data: { one: track },
    })
    expect(provider.setCollected).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['North', 'artists_id', 'artist1'],
    ['Sea', 'album_id', 'album1'],
  ])('plays only the tracks fetched for %s', async (name, field, id) => {
    await openHome()
    provider.getList.mockResolvedValueOnce({ data: [{ id: 'second' }, track] })
    fireEvent.click(
      screen.getByRole('button', { name: 'ocarine.play ' + name }),
    )
    expect(provider.getList).toHaveBeenLastCalledWith(
      'song',
      expect.objectContaining({
        filter: expect.objectContaining({ [field]: id, missing: false }),
      }),
    )
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: PLAYER_PLAY_TRACKS,
          id: 'second',
          data: { second: { id: 'second' }, one: track },
        }),
      ),
    )
  })
  it('shows the saved schedule without asking returning listeners to skip onboarding', async () => {
    savePreferences({ ...defaults, mode: 'daily' })
    await openHome()
    fireEvent.click(screen.getByText('pulse.settings'))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.queryByText('pulse.hint')).toBeNull()
    expect(dialog.getByText('pulse.dailySchedule')).toBeVisible()
    fireEvent.change(dialog.getByDisplayValue('pulse.daily'), {
      target: { value: 'hidden' },
    })
    expect(dialog.getByText('pulse.weeklySchedule')).toBeVisible()
    fireEvent.click(dialog.getByText('ocarine.playPulse'))
    await waitFor(() =>
      expect(provider.pulseMix).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'hidden' }),
      ),
    )
  })
  it('starts the available mix immediately from Pulse without opening a modal', async () => {
    await openHome()
    expect(screen.queryByRole('button', { name: 'ocarine.shuffle' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'ocarine.playPulse' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: PLAYER_PLAY_TRACKS,
          data: {
            one: expect.objectContaining({
              pulse: expect.objectContaining({ familiarity: 70 }),
            }),
          },
        }),
      ),
    )
  })
  it('does not replay the preview when Pulse has exhausted the catalog', async () => {
    provider.pulseMix.mockResolvedValue({ data: [] })
    await openHome()
    fireEvent.click(screen.getByText('ocarine.playPulse'))
    expect(await screen.findByText('pulse.exhausted')).toBeVisible()
    expect(dispatch).not.toHaveBeenCalled()
  })
  it('disables Pulse when there is no music', async () => {
    provider.getList.mockResolvedValue({ data: [] })
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )
    await screen.findByText('ocarine.empty')
    expect(
      screen.getByRole('button', { name: 'ocarine.playPulse' }),
    ).toBeDisabled()
  })
  it('remembers shelf order and visibility only for this listener', async () => {
    localStorage.setItem('username', 'first')
    const mount = () =>
      render(
        <MemoryRouter>
          <Home />
        </MemoryRouter>,
      )
    const view = mount()
    fireEvent.click(await screen.findByText('ocarine.customize'))
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'ocarine.exploreArtists' }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'ocarine.up ocarine.new' }),
    )
    view.unmount()
    const again = mount()
    await screen.findByText('First')
    expect(screen.queryByText('ocarine.exploreArtists')).toBeNull()
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(
      'ocarine.new',
    )
    again.unmount()
    localStorage.setItem('username', 'second')
    mount()
    expect(await screen.findByText('ocarine.exploreArtists')).toBeVisible()
    localStorage.clear()
  })
})
