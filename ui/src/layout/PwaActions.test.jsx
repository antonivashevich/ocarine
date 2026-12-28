import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PwaActions, UpdateNotice } from './PwaActions'
import { startPwa } from '../pwa'

vi.mock('react-admin', () => ({
  useTranslate: () => (key) => key,
  useNotify: () => vi.fn(),
}))

it('prompts once for installation and waits for consent and activation before reloading', async () => {
  const serviceWorker = new EventTarget()
  const registration = new EventTarget()
  const worker = { postMessage: vi.fn() }
  registration.waiting = worker
  serviceWorker.controller = {}
  serviceWorker.register = vi.fn().mockResolvedValue(registration)
  const reload = vi.fn()
  await startPwa(serviceWorker, reload)
  const prompt = vi.fn().mockResolvedValue({ outcome: 'dismissed' })
  render(
    <>
      <PwaActions />
      <UpdateNotice />
    </>,
  )
  const install = Object.assign(
    new Event('beforeinstallprompt', { cancelable: true }),
    { prompt },
  )
  act(() => {
    window.dispatchEvent(install)
  })
  expect(install.defaultPrevented).toBe(true)
  fireEvent.click(screen.getByText('ocarine.install'))
  expect(prompt).toHaveBeenCalledOnce()
  expect(screen.queryByText('ocarine.install')).toBeNull()
  fireEvent.click(screen.getByText('ocarine.later'))
  expect(worker.postMessage).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('ocarine.update'))
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  expect(reload).not.toHaveBeenCalled()
  act(() => {
    serviceWorker.dispatchEvent(new Event('controllerchange'))
  })
  expect(reload).toHaveBeenCalledOnce()
})
