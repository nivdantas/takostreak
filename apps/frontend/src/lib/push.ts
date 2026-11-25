import {
  deletePushSubscription,
  pushKey,
  savePushSubscription,
} from '../../api/api'

export type PushStatus = 'unsupported' | 'denied' | 'on' | 'off' | 'unavailable'

const supported = () =>
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

async function registration() {
  return navigator.serviceWorker.register('/sw.js')
}

/** Whether this browser is subscribed to reminders. */
export async function pushStatus(): Promise<PushStatus> {
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const existing = await navigator.serviceWorker.getRegistration('/sw.js')
  const subscription = await existing?.pushManager.getSubscription()
  return subscription ? 'on' : 'off'
}

const keyBytes = (base64: string) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))
}

/** Asks for permission and subscribes this browser to reminders. */
export async function enablePush(): Promise<PushStatus> {
  if (!supported()) return 'unsupported'
  let key: string
  try {
    key = (await pushKey()).publicKey
  } catch {
    return 'unavailable'
  }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted')
    return permission === 'denied' ? 'denied' : 'off'
  const worker = await registration()
  await navigator.serviceWorker.ready
  const subscription =
    (await worker.pushManager.getSubscription()) ??
    (await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(key),
    }))
  await savePushSubscription(subscription.toJSON())
  return 'on'
}

export async function disablePush(): Promise<PushStatus> {
  if (!supported()) return 'unsupported'
  const existing = await navigator.serviceWorker.getRegistration('/sw.js')
  const subscription = await existing?.pushManager.getSubscription()
  if (subscription) {
    await deletePushSubscription(subscription.endpoint).catch(() => {})
    await subscription.unsubscribe()
  }
  return 'off'
}

/**
 * Re-saves this browser's subscription for whoever is signed in now, so
 * reminders follow the account (after a password change, or another person
 * signing in on this browser).
 */
export async function claimPush() {
  if (!supported() || Notification.permission !== 'granted') return
  const existing = await navigator.serviceWorker.getRegistration('/sw.js')
  const subscription = await existing?.pushManager.getSubscription()
  if (subscription)
    await savePushSubscription(subscription.toJSON()).catch(() => {})
}
