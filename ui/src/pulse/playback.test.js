import { describe, it, expect, vi } from 'vitest'
import { createPulsePlayback } from './playback'
import { PLAYER_ADD_TRACKS } from '../actions'

function setup() {
  const track = {
    uuid: 'first',
    trackId: 'a',
    song: { pulse: { session: 'stream' } },
  }
  const queue = [track]
  const provider = {
    pulseEvent: vi.fn().mockResolvedValue({}),
    pulseMix: vi.fn().mockResolvedValue({ data: [] }),
  }
  const dispatch = vi.fn()
  const audio = { pause: vi.fn(), playByIndex: vi.fn() }
  const engine = createPulsePlayback(
    provider,
    dispatch,
    () => ({ queue }),
    () => audio,
    vi.fn(),
  )
  return { track, queue, provider, dispatch, engine, audio }
}
describe('Pulse playback', () => {
  it('ignores manual plays and does not duplicate a start on resume', async () => {
    const { engine, track, provider } = setup()
    engine.started({ uuid: 'manual', trackId: 'a', song: {} })
    engine.started(track)
    engine.started(track)
    await vi.waitFor(() => expect(provider.pulseMix).toHaveBeenCalled())
    expect(provider.pulseEvent.mock.calls).toEqual([['a', 'start', 'stream']])
  })
  it('keeps rapid skips even when the next song starts before the first request returns', async () => {
    const { engine, track, provider } = setup()
    engine.started(track)
    engine.finish('a', 8, 180, true)
    engine.started({ ...track, trackId: 'b', uuid: 'second' })
    await vi.waitFor(() =>
      expect(provider.pulseEvent).toHaveBeenCalledWith('a', 'early', 'stream'),
    )
  })
  it('ignores playback errors and does not send them as skips', async () => {
    const { engine, track, provider } = setup()
    engine.started(track)
    engine.failed()
    engine.finish('a', 3, 180, true)
    await Promise.resolve()
    expect(provider.pulseEvent.mock.calls).toEqual([['a', 'start', 'stream']])
  })
  it('refills a short queue without appending duplicate items', async () => {
    const { engine, track, provider, dispatch } = setup()
    provider.pulseMix.mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }] })
    engine.started(track)
    await vi.waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith({
        type: PLAYER_ADD_TRACKS,
        data: { b: expect.objectContaining({ id: 'b' }) },
      }),
    )
  })
  it('stops at the end if another device already started that song', async () => {
    const { engine, track, provider, audio } = setup()
    provider.pulseEvent.mockRejectedValue({ status: 409 })
    engine.started(track)
    await vi.waitFor(() => expect(audio.pause).toHaveBeenCalled())
    expect(provider.pulseMix).not.toHaveBeenCalled()
  })
})

it('does not silently resume an already completed Pulse item on loop', async () => {
  const { engine, track, provider } = setup()
  engine.started(track)
  engine.finish('a', 180, 180, false)
  engine.started(track)
  await vi.waitFor(() =>
    expect(
      provider.pulseEvent.mock.calls.filter((c) => c[1] === 'start'),
    ).toHaveLength(2),
  )
})
it('does not refill a finite radio selection with unrelated songs', async () => {
  const { engine, track, provider } = setup()
  track.song.pulse.finite = true
  engine.started(track)
  await Promise.resolve()
  expect(provider.pulseMix).not.toHaveBeenCalled()
})
it('discards an in-flight refill when the listener removes a queued track', async () => {
  const { engine, track, provider, queue, dispatch } = setup()
  queue.push(
    { ...track, uuid: 'middle', trackId: 'b' },
    { ...track, uuid: 'last', trackId: 'c' },
  )
  let resolve
  provider.pulseMix.mockReturnValue(
    new Promise((r) => {
      resolve = r
    }),
  )
  engine.started(track)
  await Promise.resolve()
  expect(provider.pulseMix).toHaveBeenCalled()
  queue.splice(1, 1)
  resolve({ data: [{ id: 'd' }] })
  await Promise.resolve()
  expect(dispatch).not.toHaveBeenCalled()
})

it('can refill from unplayed tracks skipped by jumping to the end', async () => {
  const { engine, track, provider, queue, dispatch } = setup()
  queue.unshift({ ...track, uuid: 'skipped', trackId: 'b' })
  provider.pulseMix.mockResolvedValue({ data: [{ id: 'b' }] })
  engine.started(track)
  await vi.waitFor(() =>
    expect(dispatch).toHaveBeenCalledWith({
      type: PLAYER_ADD_TRACKS,
      data: { b: expect.objectContaining({ id: 'b' }) },
    }),
  )
})
