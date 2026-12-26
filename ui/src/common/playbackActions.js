import subsonic from '../subsonic/index.js'
import { playTracks } from '../actions/index.js'

const shuffleArray = (array) => {
  const shuffled = [...array]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

const mapReplayGain = (song) => {
  const { replayGain: rg } = song
  if (!rg) {
    return song
  }

  return {
    ...song,
    ...(rg.albumGain !== undefined && { rgAlbumGain: rg.albumGain }),
    ...(rg.albumPeak !== undefined && { rgAlbumPeak: rg.albumPeak }),
    ...(rg.trackGain !== undefined && { rgTrackGain: rg.trackGain }),
    ...(rg.trackPeak !== undefined && { rgTrackPeak: rg.trackPeak }),
  }
}

export const processSongsForPlayback = (songs) => {
  const songData = {}
  const ids = []
  songs.forEach((s) => {
    const song = mapReplayGain(s)
    songData[song.id] = song
    ids.push(song.id)
  })
  return { songData, ids }
}

export const recommendedSongs = async (provider, songs) => {
  if (!songs.length) return []
  const { data } = await provider.getList('song', {
    filter: {
      id: songs.map((song) => song.id),
      recommended: true,
      missing: false,
    },
    pagination: { page: 1, perPage: songs.length },
    sort: { field: 'title', order: 'ASC' },
  })
  const allowed = new Set(data.map((song) => song.id))
  return songs.filter((song) => allowed.has(song.id))
}

export const playSimilar = async (
  dataProvider,
  dispatch,
  notify,
  id,
  options = {},
) => {
  const { seedRecord = null, shuffle = false } = options

  const res = await subsonic.getSimilarSongs2(id, 100)
  const data = res.json['subsonic-response']

  if (data.status !== 'ok') {
    throw new Error(
      `Error fetching similar songs: ${data.error?.message || 'Unknown error'} (Code: ${data.error?.code || 'unknown'})`,
    )
  }

  const seedId = seedRecord?.mediaFileId || seedRecord?.id
  const candidates = data.similarSongs2?.song || []
  let songs = await recommendedSongs(
    dataProvider,
    seedRecord
      ? [
          { ...seedRecord, id: seedId },
          ...candidates.filter((song) => song.id !== seedId),
        ]
      : candidates,
  )
  const includeSeed = seedRecord && songs[0]?.id === seedId

  if (!songs.length) {
    notify('message.noSimilarSongsFound', 'warning')
    return
  }
  if (shuffle) {
    songs = includeSeed
      ? [songs[0], ...shuffleArray(songs.slice(1))]
      : shuffleArray(songs)
  }
  const { songData, ids } = processSongsForPlayback(songs)
  dispatch(playTracks(songData, ids))
}
