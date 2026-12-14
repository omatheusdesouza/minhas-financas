// Web Push do Muse (importado pelo service worker gerado no build).
// Recebe o aviso mesmo com o app fechado e abre o Fynvault ao tocar.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = {} }
  const title = data.title || 'Muse respondeu no Fynvault'
  const options = {
    body: data.body || 'Toque para ver a resposta.',
    icon: 'brand/icon-192.png',
    badge: 'brand/icon-192.png',
    tag: 'ask-claude',
    data: { url: data.url || './' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || './'
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus()
      }
      return clients.openWindow(url)
    }),
  )
})
