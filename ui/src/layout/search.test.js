import { search } from './search'
import { list } from './music'
import { it, expect, vi } from 'vitest'

vi.mock('./music', () => ({ list: vi.fn() }))
it('tries Cyrillic after an empty Latin search and keeps the resource type', async () => {
  list.mockImplementation(async (type, sort, filter) =>
    type === 'artist' && filter.name === 'макс корж' ? [{ id: 'one' }] : [],
  )
  expect(await search('Maks Korzh', () => true)).toEqual([
    { type: 'artist', item: { id: 'one' } },
  ])
})
it('avoids extra requests for stale queries', async () => {
  list.mockReset().mockResolvedValue([])
  await search('пример', () => false)
  expect(list).toHaveBeenCalledTimes(4)
})
