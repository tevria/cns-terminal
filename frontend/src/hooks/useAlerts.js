import { useEffect, useRef, useState } from 'react'
import { API_BASE } from '../lib/api'

const POLL_INTERVAL = 30_000  // 30 s

export function useAlerts() {
  const [toasts,  setToasts]  = useState([])
  const [permissionGranted, setPermissionGranted] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  )
  const sinceRef = useRef(Date.now() / 1000)

  // Request browser notification permission
  async function requestPermission() {
    if (typeof Notification === 'undefined') return
    const result = await Notification.requestPermission()
    setPermissionGranted(result === 'granted')
  }

  // Poll /api/v1/alerts
  useEffect(() => {
    let id

    async function poll() {
      try {
        const since = sinceRef.current
        const r = await fetch(`${API_BASE}/alerts?since=${since}&limit=20`)
        if (!r.ok) return
        const { alerts } = await r.json()
        if (!alerts.length) return

        sinceRef.current = alerts[0].detected + 0.001

        // Add toasts (newest first, max 5 visible at once)
        const newToasts = alerts.slice(0, 5).map(a => ({
          ...a,
          toastId: a.id,
          addedAt: Date.now(),
        }))
        setToasts(prev => [...newToasts, ...prev].slice(0, 8))

        // Browser push notifications
        if (permissionGranted) {
          for (const a of newToasts.slice(0, 3)) {
            new Notification(`CNS Terminal — ${a.symbol}`, {
              body: `${a.signal.pattern} · ${Math.round(a.signal.confidence)}% conf`,
              icon: '/favicon.ico',
              tag: a.id,
            })
          }
        }
      } catch (_) {}
    }

    poll()
    id = setInterval(poll, POLL_INTERVAL)
    return () => clearInterval(id)
  }, [permissionGranted])

  function dismissToast(toastId) {
    setToasts(prev => prev.filter(t => t.toastId !== toastId))
  }

  return { toasts, dismissToast, permissionGranted, requestPermission }
}
