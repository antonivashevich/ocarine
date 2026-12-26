import { expect, it, vi } from 'vitest'
import { playSimilar } from './playbackActions'
import subsonic from '../subsonic'
vi.mock('../subsonic', () => ({ default: { getSimilarSongs2: vi.fn() } }))

it('preserves mix order and excludes a blocked seed and other blocked suggestions', async () => {
  subsonic.getSimilarSongs2.mockResolvedValue({
    json: {
      'subsonic-response': {
        status: 'ok',
        similarSongs2: { song: [{ id: 'b' }, { id: 'excluded' }, { id: 'a' }] },
      },
    },
  })
  const provider = {
    getList: vi.fn().mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }] }),
  }
  const dispatch = vi.fn()
  await playSimilar(provider, dispatch, vi.fn(), 'seed', {
    seedRecord: { id: 'seed' },
  })
  expect(provider.getList).toHaveBeenCalledWith(
    'song',
    expect.objectContaining({
      filter: expect.objectContaining({
        recommended: true,
        id: ['seed', 'b', 'excluded', 'a'],
      }),
    }),
  )
  const action = dispatch.mock.calls[0][0]
  expect(action.id).toBe('b')
  expect(Object.keys(action.data)).toEqual(['b', 'a'])
})
