/* eslint-disable */

import { createNavigationHandler } from './swNavigation'
import { streamWithRetry } from './swStream'

// documentation: https://developers.google.com/web/tools/workbox/modules/workbox-sw
importScripts('3rdparty/workbox/workbox-sw.js')

workbox.setConfig({
  modulePathPrefix: '3rdparty/workbox/',
  debug: false,
})

workbox.loadModule('workbox-core')
workbox.loadModule('workbox-strategies')
workbox.loadModule('workbox-routing')
workbox.loadModule('workbox-navigation-preload')
workbox.loadModule('workbox-precaching')

workbox.core.clientsClaim()

addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting())
  }
})

const networkOnly = new workbox.strategies.NetworkOnly()
const fallbackToCachedHtml = () =>
  workbox.precaching.matchPrecache('./offline.html')

const navigationHandler = createNavigationHandler(
  networkOnly,
  fallbackToCachedHtml,
)

// self.__WB_MANIFEST is default injection point
workbox.precaching.precacheAndRoute(self.__WB_MANIFEST)

// Register this strategy to handle all navigations.
workbox.routing.registerRoute(
  new workbox.routing.NavigationRoute(navigationHandler),
)

workbox.routing.registerRoute(
  ({ sameOrigin, request, url }) =>
    sameOrigin &&
    request.destination === 'audio' &&
    /\/rest\/(stream|getTranscodeStream)(\.view)?$/.test(url.pathname),
  streamWithRetry,
)
