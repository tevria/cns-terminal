import { useCallback, useState } from 'react'
import { Activity, Bell, BellOff, BellRing, List, RefreshCw, Zap } from 'lucide-react'
import PriceChart            from './components/PriceChart'
import SignalFeed            from './components/SignalFeed'
import LivePanel             from './components/LivePanel'
import PolymarketPanel       from './components/PolymarketPanel'
import AssetSelector         from './components/AssetSelector'
import StatusBar             from './components/StatusBar'
import StatsBar              from './components/StatsBar'
import TimeframeSelector     from './components/TimeframeSelector'
import WatchlistManager      from './components/WatchlistManager'
import NotificationModal     from './components/NotificationModal'
import { AlertToastContainer } from './components/AlertToast'
import { useTerminalStore }  from './store/terminalStore'
import { useMarketData }     from './hooks/useMarketData'
import { useAlerts }         from './hooks/useAlerts'

export default function App() {
  const { assetType, symbol, timeframe, isLoading, setAsset, setTimeframe } = useTerminalStore()
  const { loadAsset } = useMarketData()
  const { toasts, dismissToast, permissionGranted, requestPermission } = useAlerts()
  const [showWatchlist,     setShowWatchlist]     = useState(false)
  const [showNotifModal,    setShowNotifModal]    = useState(false)

  const handleLoad = useCallback((type, sym, tf) => {
    const resolvedTf = tf ?? timeframe
    setAsset(type, sym)
    loadAsset(type, sym, resolvedTf)
  }, [timeframe, setAsset, loadAsset])

  const handleTimeframe = useCallback((tf) => {
    setTimeframe(tf)
    loadAsset(assetType, symbol, tf)
  }, [assetType, symbol, setTimeframe, loadAsset])

  const handleRefresh = useCallback(() => {
    loadAsset(assetType, symbol, timeframe)
  }, [assetType, symbol, timeframe, loadAsset])

  return (
    <div className="flex flex-col h-screen bg-ink-950 text-white overflow-hidden select-none">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-4 py-2 border-b border-ink-700 bg-ink-900 shrink-0">
        <div className="flex items-center gap-2.5">
          <Activity size={16} className="text-cns" />
          <span className="text-sm font-bold tracking-[0.14em] text-[#e8e8e8] uppercase">
            CNS Terminal
          </span>
          <span className="text-[9px] text-ink-400 border border-ink-600 rounded px-1.5 py-0.5">
            v1.0
          </span>
        </div>

        <div className="flex items-center gap-2">
          <TimeframeSelector onChange={handleTimeframe} />

          <div className="w-px h-5 bg-ink-700" />

          <AssetSelector onLoad={handleLoad} />

          {/* Watchlist Manager */}
          <button
            onClick={() => setShowWatchlist(true)}
            title="Manage watchlist"
            className="p-1.5 rounded text-ink-500 hover:text-cns transition-colors"
          >
            <List size={14} />
          </button>

          {/* Bell: notification settings */}
          <button
            onClick={() => setShowNotifModal(v => !v)}
            title={permissionGranted ? 'Notifications on' : 'Enable notifications'}
            className={`p-1.5 rounded transition-colors ${
              permissionGranted
                ? 'text-cns hover:text-cns-hover'
                : 'text-ink-500 hover:text-ink-300'
            }`}
          >
            {permissionGranted ? <BellRing size={14} /> : <Bell size={14} />}
          </button>

          <button
            onClick={handleRefresh}
            disabled={isLoading}
            title="Re-analyze"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-cns hover:bg-cns-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-xs font-bold text-black"
          >
            {isLoading
              ? <RefreshCw size={12} className="animate-spin" />
              : <Zap size={12} />
            }
            {isLoading ? 'Loading…' : 'Analyze'}
          </button>
        </div>
      </header>

      {/* ── Stats bar ──────────────────────────────────────────────────── */}
      <StatsBar />

      {/* ── Main area ──────────────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">
        {/* Chart */}
        <main className="flex flex-1 min-w-0 p-3">
          <PriceChart />
        </main>

        {/* Right sidebar: Live data on top, signals below */}
        <aside className="w-64 shrink-0 flex flex-col border-l border-ink-700 bg-ink-900 overflow-hidden">
          <div className="shrink-0 border-b border-ink-700 overflow-y-auto max-h-[55%]">
            {assetType === 'polymarket' ? <PolymarketPanel /> : <LivePanel />}
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            <SignalFeed />
          </div>
        </aside>
      </div>

      {/* ── Status bar ─────────────────────────────────────────────────── */}
      <StatusBar />

      {/* ── Alert toasts ───────────────────────────────────────────────── */}
      <AlertToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* ── Watchlist Manager modal ─────────────────────────────────────── */}
      {showWatchlist && <WatchlistManager onClose={() => setShowWatchlist(false)} />}

      {/* ── Notification settings dropdown ──────────────────────────────── */}
      {showNotifModal && (
        <NotificationModal
          granted={permissionGranted}
          onRequest={requestPermission}
          onClose={() => setShowNotifModal(false)}
        />
      )}
    </div>
  )
}
