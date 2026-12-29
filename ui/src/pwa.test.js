import { expect, it, vi } from 'vitest'
import { startPwa } from './pwa'

it('retries a failed check after reconnecting and throttles successful checks', async () => {
  const registration = new EventTarget()
  registration.update = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(undefined)
  const worker = new EventTarget()
  worker.register = async () => registration
  await startPwa(worker)
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3601000)
  try {
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    window.dispatchEvent(new Event('online'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    window.dispatchEvent(new Event('online'))
    expect(registration.update).toHaveBeenCalledTimes(2)
  } finally {
    now.mockRestore()
  }
})
