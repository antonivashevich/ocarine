import { it, expect } from 'vitest'
import { defaults, preferences, savePreferences, outcome } from './session'

it('separates onboarding and settings by listener', () => {
  localStorage.setItem('userId', 'one')
  savePreferences({ ...defaults, familiarity: 35 })
  localStorage.setItem('userId', 'two')
  expect(preferences()).toBeNull()
  localStorage.setItem('userId', 'one')
  expect(preferences()?.familiarity).toBe(35)
  localStorage.clear()
})
it('only treats intentional skips and completed listens as feedback', () => {
  expect(outcome(8, 180, false)).toBeNull()
  expect(outcome(15, 180, true)).toBe('early')
  expect(outcome(16, 180, true)).toBeNull()
  expect(outcome(95, 180, true)).toBe('late')
  expect(outcome(145, 180, false)).toBe('complete')
  expect(outcome(8, NaN, true)).toBeNull()
})
it('discards malformed saved filters instead of breaking every play request', () => {
  localStorage.setItem(
    'ocarine.pulse.' + localStorage.getItem('userId'),
    JSON.stringify({ ...defaults, genre: null, excludeArtists: 42 }),
  )
  expect(preferences()).toBeNull()
  localStorage.clear()
})
