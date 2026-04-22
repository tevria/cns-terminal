import { useEffect, useRef } from 'react'
import { WS_BASE } from '../lib/api'

const BASE_DELAY = 1500
const MAX_DELAY  = 30000

/**
 * Persistent WebSocket with exponential-backoff reconnect.
 * Calls onMessage(parsedPayload) for every "tick" type message.
 */
export function useWebSocket(assetType, symbol, timeframe, onMessage) {
  const wsRef      = useRef(null)
  const timerRef   = useRef(null)
  const retryDelay = useRef(BASE_DELAY)
  const activeRef  = useRef(true)

  useEffect(() => {
    activeRef.current  = true
    retryDelay.current = BASE_DELAY

    function connect() {
      if (!activeRef.current) return
      const sym = encodeURIComponent(symbol)
      const url = `${WS_BASE}/ws/${assetType}/${sym}?timeframe=${timeframe}`
      const ws  = new WebSocket(url)
      wsRef.current = ws

      ws.onopen = () => {
        retryDelay.current = BASE_DELAY
      }

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data)
          if (msg.type === 'tick' && msg.payload) {
            onMessage(msg.payload)
          }
        } catch (_) {}
      }

      ws.onclose = () => {
        if (!activeRef.current) return
        timerRef.current = setTimeout(() => {
          retryDelay.current = Math.min(retryDelay.current * 1.5, MAX_DELAY)
          connect()
        }, retryDelay.current)
      }

      ws.onerror = () => ws.close()
    }

    connect()

    return () => {
      activeRef.current = false
      clearTimeout(timerRef.current)
      wsRef.current?.close()
    }
  }, [assetType, symbol, timeframe]) // eslint-disable-line react-hooks/exhaustive-deps
}
