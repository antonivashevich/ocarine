import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CollectionButton } from './CollectionButton'

const setCollected = vi.fn()
const notify = vi.fn()
const refresh = vi.fn()

vi.mock('react-admin', () => ({
  useDataProvider: () => ({ setCollected }),
  useNotify: () => notify,
  useRefresh: () => refresh,
  useTranslate: () => (key) => key,
}))

describe('<CollectionButton />', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('adds and removes tracks by mediaFileId without propagating click to parent row', async () => {
    const parentClick = vi.fn()
    setCollected.mockResolvedValueOnce({
      data: { collected: true, manual: true, reasons: ['manual'] },
    })
    const { rerender } = render(
      <div onClick={parentClick}>
        <CollectionButton record={{ id: 'row-1', mediaFileId: 'song-1' }} />
      </div>,
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'resources.collection.add' }),
    )
    await waitFor(() =>
      expect(setCollected).toHaveBeenCalledWith('song-1', true),
    )
    expect(notify).toHaveBeenCalledWith('resources.collection.added', 'info')
    expect(parentClick).not.toHaveBeenCalled()

    setCollected.mockResolvedValueOnce({
      data: { collected: false, manual: false, reasons: [] },
    })
    rerender(
      <div onClick={parentClick}>
        <CollectionButton
          record={{
            id: 'row-1',
            mediaFileId: 'song-1',
            collected: true,
            collectionReasons: ['manual'],
          }}
        />
      </div>,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'resources.collection.remove' }),
    )
    await waitFor(() =>
      expect(setCollected).toHaveBeenCalledWith('song-1', false),
    )
    expect(notify).toHaveBeenCalledWith('resources.collection.removed', 'info')
    expect(parentClick).not.toHaveBeenCalled()
  })

  it('explains when a track stays in collection due to an active like', async () => {
    const onChange = vi.fn()
    setCollected.mockResolvedValue({
      data: { collected: true, manual: false, reasons: ['artist_like'] },
    })
    render(
      <CollectionButton
        record={{
          id: 'song-1',
          collected: true,
          collectionReasons: ['manual', 'artist_like'],
        }}
        onChange={onChange}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'resources.collection.remove' }),
    )
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(expect.any(Object), true, [
        'artist_like',
      ]),
    )
    expect(notify).toHaveBeenCalledWith(
      'resources.collection.retainedByLike',
      'info',
    )
  })
})

it('adds an independent save when the artist is already liked', async () => {
  setCollected.mockResolvedValueOnce({
    data: { collected: true, reasons: ['manual', 'artist_like'] },
  })
  render(
    <CollectionButton
      record={{
        id: 'auto',
        collected: true,
        collectionReasons: ['artist_like'],
      }}
    />,
  )
  fireEvent.click(screen.getByRole('button'))
  await waitFor(() => expect(setCollected).toHaveBeenCalledWith('auto', true))
})
