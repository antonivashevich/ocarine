import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Dock from './Dock'

vi.mock('@material-ui/core', () => ({
  withWidth: () => (Component) => (props) => (
    <Component {...props} width="md" />
  ),
}))
vi.mock('react-redux', () => ({
  useDispatch: () => vi.fn(),
  useSelector: () => undefined,
}))
vi.mock('react-admin', async () => ({
  Link: (await import('react-router-dom')).Link,
  useTranslate: () => (key) => key,
}))
vi.mock('./PlayerToolbar', () => ({ default: () => null }))
vi.mock('../subsonic', () => ({ default: { getCoverArtUrl: () => '' } }))
vi.mock('../actions', () => ({}))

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
