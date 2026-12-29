import { expect, it, vi } from 'vitest'
import { playSimilar } from './playbackActions'
import subsonic from '../subsonic'
vi.mock('../config', () => ({ default: { enableExternalServices: true } }))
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
    pulseMix: vi.fn().mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }] }),
  }
  const dispatch = vi.fn()
  await playSimilar(provider, dispatch, vi.fn(), 'seed', {
    seedRecord: { id: 'seed' },
  })
  expect(provider.pulseMix).toHaveBeenCalledWith(
    expect.objectContaining({ candidates: ['seed', 'b', 'excluded', 'a'] }),
  )
  const action = dispatch.mock.calls.at(-1)[0]
  expect(action.id).toBe('b')
  expect(Object.keys(action.data)).toEqual(['b', 'a'])
})
it('uses Pulse eligibility and marks radio tracks for the rolling guard', async () => {
  subsonic.getSimilarSongs2.mockResolvedValue({
    json: {
      'subsonic-response': {
        status: 'ok',
        similarSongs2: { song: [{ id: 'one' }, { id: 'two' }] },
      },
    },
  })
  const provider = {
    getList: vi
      .fn()
      .mockResolvedValue({ data: [{ id: 'one' }, { id: 'two' }] }),
    pulseMix: vi.fn().mockResolvedValue({ data: [{ id: 'two' }] }),
  }
  const dispatch = vi.fn()
  await playSimilar(provider, dispatch, vi.fn(), 'artist')
  expect(provider.pulseMix).toHaveBeenCalledWith(
    expect.objectContaining({ candidates: ['one', 'two'] }),
  )
  expect(dispatch.mock.calls.at(-1)[0].data).toEqual({
    two: expect.objectContaining({
      pulse: expect.objectContaining({ finite: true }),
    }),
  })
})

it('keeps the selected album genres when external radio is unavailable', async () => {
  subsonic.getSimilarSongs2.mockRejectedValue(new Error('offline'))
  const provider = { pulseMix: vi.fn().mockResolvedValue({ data: [] }) }
  await playSimilar(provider, vi.fn(), vi.fn(), 'album', {
    artistId: 'artist',
    albumGenres: ['Jazz'],
  })
  expect(provider.pulseMix).toHaveBeenCalledWith(
    expect.objectContaining({ artists: ['artist'], genres: ['Jazz'] }),
  )
})
