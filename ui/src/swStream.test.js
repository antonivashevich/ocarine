import { afterEach, expect, it, vi } from 'vitest'
import { streamWithRetry } from './swStream'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('retries a busy stream once after Retry-After with the same range', async () => {
  vi.useFakeTimers()
  const request = new Request('https://example.org/rest/stream', {
    headers: { Range: 'bytes=100-' },
  })
  const busy = new Response(null, {
    status: 429,
    headers: { 'Retry-After': '5' },
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(busy))
  const result = streamWithRetry({ request })
  await vi.advanceTimersByTimeAsync(4999)
  expect(fetch).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  await expect(result).resolves.toBe(busy)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][0].headers.get('Range')).toBe('bytes=100-')
})

it.each([206, 401, 429])(
  'passes %i without Retry-After through',
  async (status) => {
    const response = new Response(null, { status })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    await expect(streamWithRetry({ request: {} })).resolves.toBe(response)
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)
