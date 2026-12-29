import { useEffect, useState } from 'react'

let installPrompt
let applyUpdate
const listeners = new Set()
function notify() {
  listeners.forEach((refresh) => refresh())
}

export async function startPwa(
  serviceWorker = navigator.serviceWorker,
  reload = () => window.location.reload(),
) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installPrompt = event
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined
    notify()
  })
  if (!serviceWorker) return
  const url = import.meta.env.DEV ? './dev-sw.js?dev-sw' : './sw.js'
  const registration = await serviceWorker.register(url, {
    updateViaCache: 'none',
  })
  let requested = false
  serviceWorker.addEventListener('controllerchange', () => {
    applyUpdate = undefined
    notify()
    if (requested) reload()
  })
  const offer = (worker) => {
    if (!worker || !serviceWorker.controller) return
    applyUpdate = () => {
      requested = true
      worker.postMessage({ type: 'SKIP_WAITING' })
    }
    notify()
  }
  const watch = () => {
    const worker = registration.installing
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && registration.active) offer(worker)
    })
  }
  offer(registration.waiting)
  watch()
  registration.addEventListener('updatefound', watch)
  let lastCheck = navigator.onLine ? Date.now() : 0
  let checking = false
  const checkUpdate = async () => {
    if (
      document.visibilityState !== 'visible' ||
      checking ||
      !navigator.onLine ||
      Date.now() - lastCheck < 3600000
    )
      return
    checking = true
    try {
      await registration.update()
      lastCheck = Date.now()
    } catch {
      // Retry on the next connectivity or visibility change.
    } finally {
      checking = false
    }
  }
  document.addEventListener('visibilitychange', checkUpdate)
  window.addEventListener('online', checkUpdate)
}

export function usePwa() {
  const [, refresh] = useState(0)
  useEffect(() => {
    const listener = () => refresh((n) => n + 1)
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, [])
  const installed =
    navigator.standalone ||
    window.matchMedia?.('(display-mode: standalone)').matches
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return {
    applyUpdate,
    showInstall:
      !installed && (Boolean(installPrompt) || (ios && window.isSecureContext)),
    install:
      installPrompt &&
      (() => {
        const prompt = installPrompt
        installPrompt = undefined
        notify()
        return prompt.prompt()
      }),
  }
}
