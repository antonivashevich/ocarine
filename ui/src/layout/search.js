import { list } from './music'

const groups = ['song', 'artist', 'album', 'playlist']
const letters = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'
const latin =
  'a b v g d e yo zh z i y k l m n o p r s t u f kh ts ch sh shch  y  e yu ya'.split(
    ' ',
  )
const pairs = letters.split('').map((c, i) => [c, latin[i]])
const toLatin = Object.fromEntries(pairs)
const toRussian = Object.fromEntries(
  pairs
    .filter(([, v]) => v)
    .reverse()
    .map(([c, v]) => [v, c]),
)
function alternative(value) {
  const q = value.toLowerCase()
  if (/[а-яё]/.test(q)) return q.replace(/[а-яё]/g, (c) => toLatin[c])
  return q.replace(
    /shch|sh|ch|zh|kh|ts|ya|yu|yo|[a-z]/g,
    (c) => toRussian[c] || c,
  )
}
async function query(q, limit = 4) {
  const rows = await Promise.all(
    groups.map(async (type) => {
      const field =
        type === 'song' ? 'title' : type === 'playlist' ? 'q' : 'name'
      const items = await list(
        type,
        type === 'song' ? 'title' : 'name',
        { [field]: q },
        limit,
        'ASC',
      )
      return items.map((item) => ({ type, item }))
    }),
  )
  return rows.flat()
}
export async function search(q, live, limit = 4) {
  const matches = await query(q, limit)
  if (matches.length || q.length < 3 || !live()) return matches
  const alt = alternative(q)
  if (alt !== q.toLowerCase() && alt.trim()) return query(alt, limit)
  return []
}
