// Tako's reminders. The backend sends a push at each habit's reminder time.
self.addEventListener('install', () => self.skipWaiting())
// Take control of open tabs right away, so a reminder can bring one to Today.
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Tako', {
      body: data.body || 'Time for your streak.',
      icon: '/tako-256.png',
      badge: '/tako-256.png',
      tag: data.tag,
      data: { url: data.url || '/app' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/app', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => client.url.startsWith(self.location.origin))
      if (open) {
        await open.focus()
        // navigate() only works on tabs this worker controls.
        if (await open.navigate(url).catch(() => null)) return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
