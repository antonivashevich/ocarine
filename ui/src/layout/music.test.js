import { dailyMix, play } from './music'
import { describe, it, expect, vi } from 'vitest'

vi.mock('../dataProvider', () => ({ default: {} }))
describe('home playback', () => {
  const tracks = Array.from({ length: 50 }, (_, i) => ({ id: 'song-' + i }))
  it('produces a stable daily queue without duplicates across sources', () => {
    const mix = dailyMix(tracks.slice(0, 10), tracks, 'user-1-day-1')
    expect(new Set(mix.map((s) => s.id)).size).toBe(24)
    expect(dailyMix(tracks.slice(0, 10), tracks, 'user-1-day-1')).toEqual(mix)
    expect(dailyMix([], tracks, 'user-2-day-1')).not.toEqual(mix)
    expect(dailyMix([], tracks, 'user-1-day-2')).not.toEqual(mix)
  })
  it('keeps saved songs outside the discovery sample and starts at the selected track', () => {
    const mix = dailyMix([{ id: 'saved' }], tracks.slice(0, 2), 'today')
    const action = play(mix, 'saved')
    expect(Object.keys(action.data)).toEqual(mix.map((s) => s.id))
    expect(action.id).toBe('saved')
    expect(action.data.saved.id).toBe('saved')
  })
})
