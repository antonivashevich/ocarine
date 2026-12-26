import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { LoveButton } from './LoveButton'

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
  'switches %s between dislike, neutral and like without opening the row',
  async (resource) => {
    const open = vi.fn()
    const view = (record) => (
      <div onClick={open}>
        <LoveButton resource={resource} record={{ id: 'a', ...record }} />
      </div>
    )
    const { rerender } = render(view({}))
    const dislike = screen.getByRole('button', { name: 'ocarine.dislike' })
    const like = screen.getByRole('button', { name: 'ocarine.like' })
    expect(dislike).toHaveAttribute('aria-pressed', 'false')
    expect(like).toHaveAttribute('aria-pressed', 'false')
    const choose = async (button, state) => {
      fireEvent.click(button)
      expect(provider.setPreference).toHaveBeenLastCalledWith(resource, {
        id: 'a',
        state,
      })
      await waitFor(() => expect(button).toBeEnabled())
    }
    await choose(dislike, 'dislike')
    rerender(view({ rating: 1 }))
    expect(dislike).toHaveAttribute('aria-pressed', 'true')
    await choose(dislike, 'neutral')
    await choose(like, 'like')
    rerender(view({ rating: 5, starred: true }))
    expect(like).toHaveAttribute('aria-pressed', 'true')
    await choose(dislike, 'dislike')
    expect(open).not.toHaveBeenCalled()
  },
)
