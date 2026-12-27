const isPlainKey = (e) => !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey

const keyHandlers = (audioInstance, playerState, onSkip) => {
  const getIndex = () => {
    const uuid = playerState?.current?.uuid
    if (!uuid || !Array.isArray(playerState?.queue)) return -1
    return playerState.queue.findIndex((item) => item.uuid === uuid)
  }

  const nextSong = () => {
    const idx = getIndex()
    return idx >= 0 ? playerState.queue[idx + 1] : null
  }

  const prevSong = () => {
    const idx = getIndex()
    return idx > 0 ? playerState.queue[idx - 1] : null
  }

  return {
    TOGGLE_PLAY: (e) => {
      e.preventDefault()
      audioInstance?.togglePlay?.()
    },
    VOL_UP: () => {
      if (audioInstance)
        audioInstance.volume = Math.min(1, audioInstance.volume + 0.1)
    },
    VOL_DOWN: () => {
      if (audioInstance)
        audioInstance.volume = Math.max(0, audioInstance.volume - 0.1)
    },
    PREV_SONG: (e) => {
      if (isPlainKey(e) && prevSong()) audioInstance?.playPrev?.()
    },
    CURRENT_SONG: () => {
      const albumId = playerState?.current?.song?.albumId
      if (albumId) window.location.href = `#/album/${albumId}/show`
    },
    NEXT_SONG: (e) => {
      if (isPlainKey(e) && nextSong() && audioInstance) {
        onSkip?.()
        audioInstance.playNext()
      }
    },
  }
}

export default keyHandlers
