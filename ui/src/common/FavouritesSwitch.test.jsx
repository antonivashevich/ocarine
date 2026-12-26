import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { FavouritesSwitch } from './FavouritesSwitch'

vi.mock('react-admin', () => ({ useTranslate: () => (key) => key }))

it('switches between favourite albums, artists and tracks and marks the active link', () => {
  render(
    <MemoryRouter initialEntries={['/song/starred?sort=starred_at']}>
      <FavouritesSwitch />
      <Route path="/artist/starred">Artist list</Route>
      <Route path="/album/starred">Album list</Route>
      <Route path="/song/starred">Track list</Route>
    </MemoryRouter>,
  )
  const tracks = screen.getByRole('link', { name: 'ocarine.tracks' })
  const albums = screen.getByRole('link', { name: 'ocarine.albums' })
  expect(tracks).toHaveAttribute('aria-current', 'page')
  fireEvent.click(albums)
  expect(screen.getByText('Album list')).toBeInTheDocument()
  expect(albums).toHaveAttribute('aria-current', 'page')
  expect(tracks).not.toHaveAttribute('aria-current')
  const artists = screen.getByRole('link', { name: 'ocarine.artists' })
  fireEvent.click(artists)
  expect(screen.getByText('Artist list')).toBeInTheDocument()
  expect(artists).toHaveAttribute('aria-current', 'page')
  expect(albums).not.toHaveAttribute('aria-current')
  fireEvent.click(tracks)
  expect(screen.getByText('Track list')).toBeInTheDocument()
  expect(tracks).toHaveAttribute('aria-current', 'page')
})
