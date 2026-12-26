import dataProvider from '../dataProvider'
import { playTracks } from '../actions'

export const list = (
  resource,
  field,
  filter = {},
  perPage = 8,
  order = 'DESC',
) =>
  dataProvider
    .getList(resource, {
      sort: { field, order },
      filter: resource === 'playlist' ? filter : { missing: false, ...filter },
      pagination: { page: 1, perPage },
    })
    .then((r) => r.data)

export const play = (songs, id) =>
  playTracks(Object.fromEntries(songs.map((s) => [s.id, s])), undefined, id)

export function dailyMix(sources, discoveries, seed) {
  const genres = new Set(sources.map((s) => s.genre).filter(Boolean))
  const picks = [
    ...new Map([...sources, ...discoveries].map((s) => [s.id, s])).values(),
  ]
  const score = (s) =>
    Array.from(seed + s.id).reduce(
      (h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0,
      2166136261,
    ) /
      2 ** 32 +
    (genres.has(s.genre) ? 0.2 : 0)
  return picks.sort((a, b) => score(b) - score(a)).slice(0, 24)
}
