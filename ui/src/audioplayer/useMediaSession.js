import { useEffect } from 'react'

function setAction(session, action, handler) {
  try {
    session.setActionHandler(action, handler)
  } catch {
    // Browsers expose different subsets of the system transport controls.
  }
}

export default function useMediaSession(audio, track, next) {
  useEffect(() => {
    const session = navigator.mediaSession
    if (!session || !audio || !track) return

    if (typeof MediaMetadata !== 'undefined') {
      const metadata = {
        title: track.name,
        artist: track.singer || track.song?.artist || '',
        album: track.song?.album || '',
      }
      try {
        session.metadata = new MediaMetadata({
          ...metadata,
          artwork: track.cover ? [{ src: track.cover }] : [],
        })
      } catch {
        session.metadata = new MediaMetadata(metadata)
      }
    }

    const seekable = () =>
      !track.isRadio && Number.isFinite(audio.duration) && audio.duration > 0
    const clamp = (time) => Math.max(0, Math.min(time, audio.duration))
    const sync = () => {
      session.playbackState = audio.paused || audio.ended ? 'paused' : 'playing'
      if (seekable()) {
        session.setPositionState?.({
          duration: audio.duration,
          position: clamp(audio.currentTime),
          playbackRate: audio.playbackRate || 1,
        })
      } else session.setPositionState?.()
    }
    const seek = (time) => {
      if (seekable() && Number.isFinite(time)) audio.currentTime = clamp(time)
    }
    const actions = {
      play: () => {
        if (audio.paused) audio.togglePlay({ action: 'play' })
      },
      pause: () => {
        if (!audio.paused) audio.togglePlay({ action: 'pause' })
      },
      previoustrack: () => audio.playPrev(),
      nexttrack: next,
      ...(!track.isRadio && {
        seekto: ({ seekTime }) => seek(seekTime),
        seekforward: ({ seekOffset = 10 }) =>
          seek(audio.currentTime + seekOffset),
        seekbackward: ({ seekOffset = 10 }) =>
          seek(audio.currentTime - seekOffset),
      }),
    }
    const events = [
      'play',
      'pause',
      'ended',
      'durationchange',
      'seeked',
      'ratechange',
      'emptied',
    ]
    Object.entries(actions).forEach(([name, handler]) =>
      setAction(session, name, handler),
    )
    events.forEach((event) => audio.addEventListener(event, sync))
    sync()
    return () => {
      events.forEach((event) => audio.removeEventListener(event, sync))
      Object.keys(actions).forEach((name) => setAction(session, name, null))
      session.metadata = null
      session.playbackState = 'none'
      session.setPositionState?.()
    }
  }, [audio, track, next])
}
