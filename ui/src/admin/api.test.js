import { expect, it, vi } from 'vitest'
import { adminFetch } from './api'

vi.mock('../config', () => ({ default: {} }))

it('authenticates native API requests and stores the refreshed token', async () => {
  localStorage.setItem('token', 'before')
  const request = vi
    .fn()
    .mockResolvedValue(
      new Response('{}', { headers: { 'X-ND-Authorization': 'after' } }),
    )
  vi.stubGlobal('fetch', request)
  try {
    await adminFetch('/api/security/2fa')
    expect(request.mock.calls[0][1].headers['X-ND-Authorization']).toBe(
      'Bearer before',
    )
    expect(localStorage.getItem('token')).toBe('after')
  } finally {
    vi.unstubAllGlobals()
    localStorage.clear()
  }
})
