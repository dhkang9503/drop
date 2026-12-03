export function registerOfflineUpdates(canReload: () => boolean) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return

  const workers = navigator.serviceWorker
  let controller = workers.controller
  let registration: ServiceWorkerRegistration | undefined
  let checking = false
  let pending = false

  const apply = () => {
    if (!pending || document.hidden || !navigator.onLine || !canReload()) return
    pending = false
    window.location.reload()
  }

  const check = () => {
    if (document.hidden || !navigator.onLine) return
    if (pending) {
      apply()
      return
    }
    if (checking || !registration?.active) return
    checking = true
    void registration.update().catch(() => undefined).finally(() => { checking = false })
  }

  workers.addEventListener('controllerchange', () => {
    const next = workers.controller
    if (controller && next && controller !== next) pending = true
    controller = next
    apply()
  })
  document.addEventListener('visibilitychange', check)
  window.addEventListener('focus', check)
  window.addEventListener('online', check)
  window.addEventListener('pageshow', check)
  window.setInterval(check, 30_000)
  void workers.register('/sw.js', { updateViaCache: 'none' }).then(registered => {
    registration = registered
    check()
  }).catch(() => undefined)

  return { apply, check }
}
