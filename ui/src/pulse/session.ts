export type Artist = { id: string; name: string }
export type Preferences = {
  artists: Artist[]
  genres: string[]
  excludeArtists: Artist[]
  excludeGenres: string[]
  genre: string
  mood: string
  language: string
  activity: string
  mode: string
  familiarity: number
}

export const modes = [
  'pulse',
  'favourites',
  'surprise',
  'daily',
  'repeats',
  'morning',
  'evening',
  'focus',
  'workout',
  'discovery',
  'new',
  'nostalgia',
  'hidden',
  'monthly',
]

export const defaults: Preferences = {
  artists: [],
  genres: [],
  excludeArtists: [],
  excludeGenres: [],
  genre: '',
  mood: '',
  language: '',
  activity: '',
  mode: 'pulse',
  familiarity: 70,
}

const key = () => 'ocarine.pulse.' + localStorage.getItem('userId')

export function preferences(): Preferences | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key()) || 'null')
    if (!saved || !Array.isArray(saved.artists) || !Array.isArray(saved.genres))
      return null
    const value: Preferences = { ...defaults, ...saved }
    if (
      ![value.genre, value.language, value.mood].every(
        (v) => typeof v === 'string',
      ) ||
      !modes.includes(value.mode) ||
      !['', 'focus', 'workout'].includes(value.activity) ||
      !Number.isInteger(value.familiarity) ||
      value.familiarity < 0 ||
      value.familiarity > 100 ||
      ![value.artists, value.excludeArtists].every(
        (list) =>
          Array.isArray(list) &&
          list.every(
            (a) => typeof a?.id === 'string' && typeof a.name === 'string',
          ),
      ) ||
      ![value.genres, value.excludeGenres].every(
        (list) =>
          Array.isArray(list) && list.every((g) => typeof g === 'string'),
      )
    )
      return null
    return value
  } catch {
    return null
  }
}

export function savePreferences(settings: Preferences) {
  localStorage.setItem(key(), JSON.stringify(settings))
}

export function mixOptions(settings: Preferences, session: string, seed = '') {
  return {
    ...settings,
    session,
    seed,
    genre: settings.genre.trim(),
    language: settings.language.trim(),
    mood: settings.mood.trim(),
    artists: settings.artists.map((a) => a.id),
    excludeArtists: settings.excludeArtists.map((a) => a.id),
  }
}

export function outcome(seconds: number, duration: number, skipped: boolean) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(seconds))
    return null
  if (seconds > duration * 0.8) return 'complete'
  if (!skipped) return null
  if (seconds <= 15) return 'early'
  return seconds >= duration / 2 ? 'late' : null
}
