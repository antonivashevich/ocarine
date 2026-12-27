import { v4 as uuid } from 'uuid'
import { playTracks, addTracks, shuffleTracks, setPlayMode } from '../actions'
import { mixOptions, outcome } from './session'

export async function playPulse(
  provider,
  dispatch,
  settings,
  shuffle = false,
  seed = '',
) {
  const pulse = mixOptions(settings, uuid(), seed)
  const { data } = await provider.pulseMix(pulse)
  if (!data.length) return false
  const tracks = Object.fromEntries(
    data.map((song) => [song.id, { ...song, pulse }]),
  )
  dispatch(setPlayMode('order'))
  dispatch(shuffle ? shuffleTracks(tracks) : playTracks(tracks))
  return true
}

export function createPulsePlayback(
  provider,
  dispatch,
  currentState,
  audio,
  warn,
) {
  let active
  function started(info) {
    const pulse = info.song?.pulse
    if (!pulse) {
      active = null
      return
    }
    if (active && active.uuid === info.uuid && !active.finished) return
    const event = {
      uuid: info.uuid,
      id: info.trackId,
      session: pulse.session,
      finished: false,
    }
    active = event
    event.ready = provider
      .pulseEvent(event.id, 'start', event.session)
      .then(() => {
        if (active !== event) return true
        const { queue } = currentState()
        const index = queue.findIndex((t) => t.uuid === event.uuid)
        if (
          !pulse.finite &&
          index >= 0 &&
          index >= queue.length - 3 &&
          queue.at(-1)?.song?.pulse?.session === pulse.session
        ) {
          const order = queue.map((item) => item.uuid)
          const queued = queue.slice(index).map((t) => t.trackId)
          provider
            .pulseMix({ ...pulse, queued })
            .then(({ data }) => {
              const latest = currentState().queue
              if (
                !data.length ||
                latest.length !== order.length ||
                latest.some((item, i) => item.uuid !== order[i])
              )
                return
              const existing = new Set(latest.map((t) => t.trackId))
              const more = data.filter((t) => !existing.has(t.id))
              if (more.length)
                dispatch(
                  addTracks(
                    Object.fromEntries(
                      more.map((song) => [song.id, { ...song, pulse }]),
                    ),
                  ),
                )
            })
            .catch(warn)
        }
        return true
      })
      .catch((error) => {
        if (active === event) {
          event.finished = true
          const { queue } = currentState()
          const index = queue.findIndex((t) => t.uuid === event.uuid)
          if (index < 0) return false
          if ([404, 409].includes(error.status) && index + 1 < queue.length)
            audio()?.playByIndex(index + 1)
          else {
            audio()?.pause()
            warn()
          }
        }
        return false
      })
  }
  function finish(id, seconds, duration, skipped) {
    const event = active
    if (!event || event.finished || event.id !== id) return
    event.finished = true
    const signal = outcome(seconds, duration, skipped)
    if (signal)
      event.ready
        .then((ok) => ok && provider.pulseEvent(id, signal, event.session))
        .catch(warn)
  }
  return {
    started,
    finish,
    failed: () => {
      active = null
    },
  }
}
