import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { CollectionSwitch } from './CollectionSwitch'

vi.mock('react-admin', () => ({ useTranslate: () => (key) => key }))

it('switches between collection tracks, albums and artists and marks the active link', () => {
  render(
    <MemoryRouter initialEntries={['/collection']}>
      <CollectionSwitch />
      <Route path="/collection">Collection tracks</Route>
      <Route path="/album/collected">Collection albums</Route>
      <Route path="/artist/collected">Collection artists</Route>
    </MemoryRouter>,
  )
  const tracks = screen.getByRole('link', { name: 'ocarine.tracks' })
  const albums = screen.getByRole('link', { name: 'ocarine.albums' })
  const artists = screen.getByRole('link', { name: 'ocarine.artists' })
  expect(tracks).toHaveAttribute('aria-current', 'page')
  fireEvent.click(albums)
  expect(screen.getByText('Collection albums')).toBeInTheDocument()
  expect(albums).toHaveAttribute('aria-current', 'page')
  fireEvent.click(artists)
  expect(screen.getByText('Collection artists')).toBeInTheDocument()
  expect(artists).toHaveAttribute('aria-current', 'page')
})
