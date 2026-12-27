import { search } from './search'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import SearchPage from './SearchPage'

const mockDispatch = vi.fn()
const mockSetPreference = vi.fn().mockResolvedValue({ data: {} })
const mockGetOne = vi.fn().mockResolvedValue({ data: {} })
const mockState = {
  library: { selectedLibraries: [] },
  player: { current: null },
}
const mockProvider = {
  setPreference: mockSetPreference,
  getOne: mockGetOne,
  setCollected: vi.fn().mockResolvedValue({ data: { collected: true } }),
}
const mockTranslate = (k) => k
const mockNotify = vi.fn()
const mockRefresh = vi.fn()

vi.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (sel) => sel(mockState),
}))

vi.mock('react-admin', () => ({
  useAuthenticated: () => {},
  useTranslate: () => mockTranslate,
  useVersion: () => 1,
  useDataProvider: () => mockProvider,
  useNotify: () => mockNotify,
  useRefresh: () => mockRefresh,
  useRecordContext: ({ record }) => record,
}))

vi.mock('../config', () => ({ default: { enableFavourites: true } }))
vi.mock('../subsonic', () => ({
  default: { getCoverArtUrl: () => 'cover.jpg' },
}))
vi.mock('../i18n/useDateLocale', () => ({ useDateLocale: () => 'en' }))
vi.mock('./search', () => ({
  search: vi.fn().mockResolvedValue([
    {
      type: 'song',
      item: {
        id: 's1',
        title: 'Disliked Song',
        artist: 'Artist',
        rating: 1,
        starred: false,
      },
    },
  ]),
}))

describe('<SearchPage />', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('surfaces disliked songs in search and allows undoing dislike without starting playback', async () => {
    render(
      <MemoryRouter initialEntries={['/search?q=Disliked']}>
        <SearchPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Disliked Song')).toBeInTheDocument()
    const dislikeBtn = screen.getByRole('button', { name: 'ocarine.dislike' })
    expect(dislikeBtn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(dislikeBtn)
    await waitFor(() =>
      expect(mockSetPreference).toHaveBeenCalledWith('song', {
        id: 's1',
        state: 'neutral',
      }),
    )
    expect(mockDispatch).not.toHaveBeenCalled()
  })
})

it('reaches and recovers a disliked song beyond the first 24 matches', async () => {
  const matches = Array.from({ length: 24 }, (_, i) => ({
    type: 'song',
    item: { id: String(i), title: 'Repeat' },
  }))
  search
    .mockResolvedValueOnce(matches)
    .mockResolvedValueOnce([
      ...matches,
      { type: 'song', item: { id: 'last', title: 'Repeat', rating: 1 } },
    ])
  render(
    <MemoryRouter initialEntries={['/search?q=Repeat']}>
      <SearchPage />
    </MemoryRouter>,
  )
  fireEvent.click(
    await screen.findByRole('button', { name: 'ocarine.loadMore' }),
  )
  await waitFor(() =>
    expect(search).toHaveBeenLastCalledWith('Repeat', expect.any(Function), 48),
  )
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'ocarine.dislike',
      pressed: true,
    }),
  )
  expect(mockSetPreference).toHaveBeenCalledWith('song', {
    id: 'last',
    state: 'neutral',
  })
})
