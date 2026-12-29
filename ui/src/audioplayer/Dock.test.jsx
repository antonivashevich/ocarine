import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Dock from './Dock'

const clearQueue = vi.hoisted(() => vi.fn(() => ({ type: 'CLEAR_QUEUE' })))
const dispatch = vi.hoisted(() => vi.fn())

vi.mock('@material-ui/core', () => ({
  withWidth: () => (Component) =>
    function WithWidth(props) {
      return <Component {...props} width="md" />
    },
}))
vi.mock('react-redux', () => ({
  useDispatch: () => dispatch,
  useSelector: () => undefined,
}))
vi.mock('react-admin', async () => ({
  Link: (await import('react-router-dom')).Link,
  useTranslate: () => (key) => key,
}))
vi.mock('./PlayerToolbar', () => ({ default: () => null }))
vi.mock('../subsonic', () => ({ default: { getCoverArtUrl: () => '' } }))
vi.mock('../actions', () => ({ clearQueue }))

it('opens the track artist from the dock and expanded player', () => {
  const song = { artist: 'North', artistId: 'n', albumId: 'a' }
  const queue = [{ name: 'Sea', singer: song.artist, song }]
  render(
    <MemoryRouter>
      <Dock state={{ queue }} />
      <Route path="/artist/n/show">Artist page</Route>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('link', { name: 'North' }))
  expect(screen.getByText('Artist page')).toBeTruthy()
  fireEvent.click(screen.getByAltText('Sea'))
  fireEvent.click(screen.getAllByRole('link', { name: 'North' })[0])
  expect(screen.queryByRole('heading', { name: 'Sea' })).toBeNull()
})

it('keeps the expanded player and seek position when the queue closes', () => {
  const song = { title: 'Sea', suffix: 'flac', bitRate: 910 }
  const queue = [{ uuid: '1', name: 'Sea', song, duration: 210 }]
  const audio = new Audio()
  audio.currentTime = 83
  const onQualityChange = vi.fn()
  render(
    <MemoryRouter>
      <Dock
        audio={audio}
        state={{ queue }}
        quality="auto"
        onQualityChange={onQualityChange}
      />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByAltText('Sea'))
  fireEvent.click(screen.getByRole('button', { name: 'ocarine.queue' }))
  expect(screen.getByRole('heading', { name: 'Sea' })).toBeVisible()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.getByRole('slider', { name: 'ocarine.seek' })).toHaveValue('83')
  fireEvent.change(
    screen.getByRole('combobox', { name: 'ocarine.playbackQuality' }),
    { target: { value: '128' } },
  )
  expect(onQualityChange).toHaveBeenCalledWith('128')
  expect(screen.getByRole('heading', { name: 'Sea' })).toBeVisible()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('heading', { name: 'Sea' })).toBeNull()
})

it('does not crash when a track contains malformed lyrics JSON', () => {
  const queue = [{ uuid: '1', name: 'Broken', song: { lyrics: '{not-json' } }]
  render(
    <MemoryRouter>
      <Dock audio={new Audio()} state={{ queue }} />
    </MemoryRouter>,
  )
  expect(screen.getByText('Broken')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'ocarine.lyrics' })).toBeNull()
})

it('requires a second tap to clear a multi-track queue', () => {
  clearQueue.mockClear()
  const queue = [
    { uuid: '1', name: 'One', song: {} },
    { uuid: '2', name: 'Two', song: {} },
  ]
  render(
    <MemoryRouter>
      <Dock audio={new Audio()} state={{ queue }} />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'ocarine.queue' }))
  fireEvent.click(screen.getByRole('button', { name: 'ocarine.clear' }))
  expect(clearQueue).not.toHaveBeenCalled()
  fireEvent.click(
    screen.getByRole('button', { name: 'ra.action.confirm ocarine.clear' }),
  )
  expect(clearQueue).toHaveBeenCalledTimes(1)
})

it('keeps system playback controls in sync and releases them on queue clear', () => {
  const handlers = {}
  const session = {
    setActionHandler(action, handler) {
      if (action === 'seekbackward') throw new Error('Unsupported')
      handlers[action] = handler
    },
    setPositionState: vi.fn(),
  }
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: session,
  })
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(data) {
        Object.assign(this, data)
      }
    },
  )
  const audio = new Audio()
  let paused = true
  Object.defineProperties(audio, {
    paused: { get: () => paused },
    duration: { value: 100 },
  })
  audio.togglePlay = vi.fn(() => {
    paused = !paused
    audio.dispatchEvent(new Event(paused ? 'pause' : 'play'))
  })
  audio.playNext = vi.fn()
  audio.playPrev = vi.fn()
  const skip = vi.fn()
  const view = (queue) => (
    <MemoryRouter>
      <Dock audio={audio} onSkip={skip} state={{ queue }} />
    </MemoryRouter>
  )
  try {
    const { rerender, unmount } = render(
      view([
        { uuid: '1', name: 'Sea', singer: 'North', song: { album: 'Ocean' } },
      ]),
    )
    expect(session.metadata).toMatchObject({
      title: 'Sea',
      artist: 'North',
      album: 'Ocean',
    })
    handlers.play()
    handlers.play()
    expect(session.playbackState).toBe('playing')
    handlers.pause()
    handlers.pause()
    expect(audio.togglePlay).toHaveBeenCalledTimes(2)
    handlers.seekto({ seekTime: 94 })
    handlers.seekforward({ seekOffset: 20 })
    expect(audio.currentTime).toBe(100)
    handlers.nexttrack()
    expect(skip).toHaveBeenCalledTimes(1)
    expect(audio.playNext).toHaveBeenCalledOnce()
    handlers.previoustrack()
    expect(audio.playPrev).toHaveBeenCalledOnce()
    rerender(view([{ uuid: '2', name: 'Live', isRadio: true }]))
    expect(handlers.seekto).toBeNull()
    expect(session.metadata.title).toBe('Live')
    rerender(view([]))
    expect(handlers.play).toBeNull()
    expect(session.metadata).toBeNull()
    expect(session.playbackState).toBe('none')
    unmount()
  } finally {
    delete navigator.mediaSession
    vi.unstubAllGlobals()
  }
})

it('closes lyrics when the next track is instrumental', () => {
  const audio = new Audio()
  const view = (lyrics) => (
    <MemoryRouter>
      <Dock
        audio={audio}
        state={{
          queue: [{ uuid: lyrics || 'next', name: 'Track', song: { lyrics } }],
        }}
      />
    </MemoryRouter>
  )
  const { rerender } = render(view('[{"line":[{"value":"Line"}]}]'))
  fireEvent.click(screen.getByRole('button', { name: 'ocarine.lyrics' }))
  expect(screen.getByText('Line')).toBeVisible()
  rerender(view(null))
  expect(screen.queryByRole('complementary')).toBeNull()
})

it('closes the upcoming list for Pulse and keeps next available', () => {
  const audio = new Audio()
  audio.playNext = vi.fn()
  const view = (song) => (
    <MemoryRouter>
      <Dock
        audio={audio}
        state={{
          queue: [
            { uuid: '1', name: 'One', song },
            { uuid: '2', name: 'Two', song },
          ],
        }}
      />
    </MemoryRouter>
  )
  const { rerender } = render(view({}))
  fireEvent.click(
    screen.getByLabelText('ocarine.queue', { selector: 'button' }),
  )
  expect(screen.getByText('Two')).toBeVisible()
  rerender(view({ pulse: { session: 'mix' } }))
  expect(screen.queryByText('Two')).toBeNull()
  for (const key of ['queue', 'shuffle']) {
    expect(screen.queryByRole('button', { name: 'ocarine.' + key })).toBeNull()
  }
  fireEvent.click(screen.getByLabelText('ocarine.next'))
  expect(audio.playNext).toHaveBeenCalledOnce()
  rerender(view({}))
  expect(screen.getByLabelText('ocarine.queue')).toBeVisible()
  expect(screen.getByLabelText('ocarine.shuffle')).toBeVisible()
})
