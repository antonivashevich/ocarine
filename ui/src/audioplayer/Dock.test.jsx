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
