import { useCallback } from 'react'
import { useTerminalStore } from '../store/terminalStore'
import { API_BASE as API } from '../lib/api'

export function useMarketData() {
  const {
    setCandles, setSignals, setStats,
    setLoading, setError,
    setPolyMarkets, setPolyMarketsLoading,
  } = useTerminalStore()

  const loadAsset = useCallback(async (assetType, symbol, timeframe = '5m') => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(
        `${API}/analyze/${assetType}/${encodeURIComponent(symbol)}?timeframe=${timeframe}`
      )
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.detail || body.error || `HTTP ${res.status}`)
      }
      const data = await res.json()
      setCandles(data.candles  ?? [])
      setSignals(data.signals  ?? [])
      setStats(data.stats      ?? null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [setCandles, setSignals, setStats, setLoading, setError])

  const loadPolyMarkets = useCallback(async (limit = 20) => {
    setPolyMarketsLoading(true)
    try {
      const res = await fetch(`${API}/markets/polymarket?limit=${limit}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setPolyMarkets(await res.json())
    } catch (_) {
      setPolyMarkets([])
    } finally {
      setPolyMarketsLoading(false)
    }
  }, [setPolyMarkets, setPolyMarketsLoading])

  return { loadAsset, loadPolyMarkets }
}
