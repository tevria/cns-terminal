import { useState, useEffect, useRef } from 'react'
import { useTerminalStore } from '../store/terminalStore'
import { API_BASE } from '../lib/api'

function fmt(n, d = 2) {
  if (n == null || isNaN(n)) return '—'
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}

function fmtBig(n) {
  if (!n) return '—'
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'
  return n.toFixed(2)
}

export default function LivePanel() {
  const { assetType, symbol, lastTick, chartStats } = useTerminalStore()
  const [ticker,     setTicker]     = useState(null)
  const [recentTicks, setRecentTicks] = useState([])
  const [flashClass, setFlashClass] = useState('')
  const prevPrice = useRef(null)

  // Fetch bid/ask ticker every 5 s (crypto only — uses Binance public feed)
  useEffect(() => {
    if (assetType !== 'crypto') { setTicker(null); return }

    async function fetchTicker() {
      try {
        const r = await fetch(`${API_BASE}/ticker/${encodeURIComponent(symbol)}`)
        if (r.ok) setTicker(await r.json())
      } catch (_) {}
    }

    fetchTicker()
    const id = setInterval(fetchTicker, 5000)
    return () => clearInterval(id)
  }, [assetType, symbol])

  // Animate price flash and build recent-tick feed from WS ticks
  useEffect(() => {
    if (!lastTick) return
    const prev = prevPrice.current
    if (prev !== null && prev !== lastTick.close) {
      const cls = lastTick.close > prev ? 'flash-green' : 'flash-red'
      setFlashClass(cls)
      const id = setTimeout(() => setFlashClass(''), 700)
      return () => clearTimeout(id)
    }
    prevPrice.current = lastTick.close
    setRecentTicks(prev => {
      const dir = prev[0]
        ? (lastTick.close > prev[0].price ? 'up' : lastTick.close < prev[0].price ? 'dn' : 'eq')
        : 'eq'
      return [{ price: lastTick.close, dir, ts: Date.now() }, ...prev].slice(0, 10)
    })
  }, [lastTick])

  const displayPrice = lastTick?.close ?? chartStats?.price

  return (
    <div className="flex flex-col overflow-hidden">
      {/* ── Live Price ──────────────────────────────────────────────── */}
      <div className="px-3 pt-3 pb-2.5 border-b border-ink-700">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-cns pulse-dot shrink-0" />
          <span className="text-[9px] font-bold text-ink-400 uppercase tracking-widest">Live Price</span>
        </div>
        <div className={`text-2xl font-bold tabular-nums leading-none ${flashClass}`}>
          {displayPrice ? `$${fmt(displayPrice)}` : <span className="text-ink-500">—</span>}
        </div>
        {ticker && (
          <div className={`text-xs font-semibold mt-1 tabular-nums ${ticker.change_pct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {ticker.change_pct >= 0 ? '+' : ''}{ticker.change_pct.toFixed(2)}%
            <span className="text-ink-500 font-normal ml-1.5">today</span>
          </div>
        )}
      </div>

      {/* ── Bid / Ask ───────────────────────────────────────────────── */}
      {ticker && (
        <div className="px-3 py-2.5 border-b border-ink-700">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-bold text-ink-400 uppercase tracking-widest">Spread</span>
            <span className="text-[9px] text-ink-500 tabular-nums">{ticker.spread_pct.toFixed(4)}%</span>
          </div>
          <div className="flex gap-1.5">
            <div className="flex-1 bg-green-950/25 border border-green-900/30 rounded p-2">
              <div className="text-[9px] text-ink-500 mb-0.5">BID</div>
              <div className="text-[11px] font-bold text-green-400 tabular-nums">${fmt(ticker.bid)}</div>
            </div>
            <div className="flex-1 bg-red-950/25 border border-red-900/30 rounded p-2">
              <div className="text-[9px] text-ink-500 mb-0.5">ASK</div>
              <div className="text-[11px] font-bold text-red-400 tabular-nums">${fmt(ticker.ask)}</div>
            </div>
          </div>
          {/* Spread bar */}
          <div className="mt-2 h-1 bg-ink-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-cns rounded-full"
              style={{ width: `${Math.min(100, ticker.spread_pct * 400)}%` }}
            />
          </div>
        </div>
      )}

      {/* ── 24h Stats grid ──────────────────────────────────────────── */}
      {ticker && (
        <div className="px-3 py-2.5 border-b border-ink-700">
          <div className="text-[9px] font-bold text-ink-400 uppercase tracking-widest mb-1.5">24H Stats</div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            {[
              ['Open',    `$${fmt(ticker.open_24h)}`],
              ['Vol',     `${fmt(ticker.volume / 1000, 1)}K`],
              ['Trades',  `${(ticker.trades_24h / 1000).toFixed(1)}K`],
              ['USD Vol', fmtBig(ticker.quote_volume)],
            ].map(([label, value]) => (
              <div key={label}>
                <div className="text-[9px] text-ink-500">{label}</div>
                <div className="text-[11px] font-semibold text-[#e8e8e8] tabular-nums">{value}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Recent Ticks ────────────────────────────────────────────── */}
      {recentTicks.length > 0 && (
        <div className="px-3 py-2.5 border-b border-ink-700">
          <div className="text-[9px] font-bold text-ink-400 uppercase tracking-widest mb-1.5">Tick Feed</div>
          <div className="space-y-px">
            {recentTicks.map((t, i) => (
              <div key={i} className="flex items-center justify-between">
                <span className={`text-[10px] font-mono tabular-nums
                  ${t.dir === 'up' ? 'text-green-400' : t.dir === 'dn' ? 'text-red-400' : 'text-ink-500'}`}>
                  {t.dir === 'up' ? '▲' : t.dir === 'dn' ? '▼' : '─'} ${fmt(t.price)}
                </span>
                <span className="text-[9px] text-ink-600 tabular-nums">
                  {new Date(t.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {!ticker && !recentTicks.length && (
        <div className="px-3 py-4 text-[10px] text-ink-600 text-center">
          Select a crypto asset and click Analyze.
        </div>
      )}
    </div>
  )
}
