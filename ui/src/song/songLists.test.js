import { describe, it, expect } from 'vitest'
import { songLists } from './songLists'

describe('song lists', () => {
  it('exposes a starred favourites view sorted by starred_at', () => {
    expect(songLists.starred).toBeDefined()
    expect(songLists.starred.params).toContain('sort=starred_at')
    expect(songLists.starred.params).toContain('order=DESC')
    expect(songLists.starred.params).toContain('filter={"starred":true}')
  })
})
