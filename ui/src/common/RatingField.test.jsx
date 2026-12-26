import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { RatingField } from './RatingField'

const provider = {
  setPreference: vi.fn().mockResolvedValue({ data: {} }),
  getOne: vi.fn().mockResolvedValue({ data: {} }),
}
vi.mock('../config', () => ({ default: { enableFavourites: true } }))
vi.mock('../subsonic', () => ({ default: {} }))
vi.mock('../i18n/useDateLocale', () => ({ useDateLocale: () => 'en' }))
vi.mock('react-admin', () => ({
  useDataProvider: () => provider,
  useNotify: () => vi.fn(),
  useRecordContext: ({ record }) => record,
  useRefresh: () => vi.fn(),
  useTranslate: () => (key) => key,
}))

it.each(['song', 'album', 'artist'])(
  'toggles the %s rating heart without opening its row',
  async (resource) => {
    const open = vi.fn()
    const view = (starred) => (
      <div onClick={open}>
        <RatingField resource={resource} record={{ id: 'a', starred }} />
      </div>
    )
    const { rerender } = render(view(false))
    const heart = screen.getByRole('button', { name: 'ocarine.like' })
    expect(heart).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(heart)
    expect(provider.setPreference).toHaveBeenLastCalledWith(resource, {
      id: 'a',
      state: 'like',
    })
    await waitFor(() => expect(heart).toBeEnabled())
    rerender(view(true))
    expect(heart).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(heart)
    expect(provider.setPreference).toHaveBeenLastCalledWith(resource, {
      id: 'a',
      state: 'neutral',
    })
    await waitFor(() => expect(heart).toBeEnabled())
    expect(open).not.toHaveBeenCalled()
  },
)
