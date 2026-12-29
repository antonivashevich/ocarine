import subsonic from '../subsonic/index.js'
import { v4 as uuid } from 'uuid'
import { defaults, preferences, mixOptions } from '../pulse/session'
import config from '../config'
import { playTracks, setPlayMode } from '../actions/index.js'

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

  const settings = preferences() || defaults
  const pulse = mixOptions({ ...settings, mode: 'pulse' }, uuid())
  const seedId = seedRecord?.mediaFileId || seedRecord?.id
  let similar = []
  if (config.enableExternalServices !== false) {
    try {
      const res = await subsonic.getSimilarSongs2(id, 100)
      similar = res.json['subsonic-response'].similarSongs2?.song || []
    } catch {
      // Local metadata can still seed radio when the similarity service is down.
    }
  }
  const candidates = seedRecord
    ? [{ ...seedRecord, id: seedId }, ...similar.filter((s) => s.id !== seedId)]
    : similar
  let songs
  if (similar.length) {
    const { data } = await dataProvider.pulseMix({
      ...pulse,
      candidates: candidates.map((s) => s.id),
    })
    const allowed = new Set(data.map((s) => s.id))
    songs = candidates.filter((s) => allowed.delete(s.id))
  } else {
    const artist = options.artistId || seedRecord?.artistId || id
    const { data } = await dataProvider.pulseMix({
      ...pulse,
      artists: [artist],
      genres: seedRecord?.genre
        ? [seedRecord.genre]
        : options.albumGenres || [],
    })
    songs = data
    if (seedId) {
      const { data: seed } = await dataProvider.pulseMix({
        ...pulse,
        candidates: [seedId],
      })
      songs = [...seed, ...songs.filter((s) => s.id !== seedId)]
    }
  }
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
  const { songData, ids } = processSongsForPlayback(
    songs.map((song) => ({
      ...song,
      pulse: { session: pulse.session, finite: true },
    })),
  )
  dispatch(setPlayMode('order'))
  dispatch(playTracks(songData, ids))
}
