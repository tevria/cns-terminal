import { useState, useEffect, useCallback } from 'react'
import { API_BASE } from '../lib/api'
import { X, Plus, Trash2, Radio, AlertTriangle, ChevronDown } from 'lucide-react'

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h']

const TIER_PRESETS = {
  'Blue Chips':   { symbols: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'],                          conf: 75 },
  'Large Alts':   { symbols: ['BNB/USDT', 'XRP/USDT', 'AVAX/USDT', 'LINK/USDT'],            conf: 73 },
  'Meme Coins':   { symbols: ['DOGE/USDT', 'SHIB/USDT', 'PEPE/USDT', 'WIF/USDT', 'BONK/USDT', 'FLOKI/USDT'], conf: 68 },
}

function statusColor(running) {
  return running ? 'text-green-400' : 'text-red-400'
}

export default function WatchlistManager({ onClose }) {
  const [status,     setStatus]     = useState(null)
  const [symbol,     setSymbol]     = useState('')
  const [timeframe,  setTimeframe]  = useState('5m')
  const [minConf,    setMinConf]    = useState(70)
  const [adding,     setAdding]     = useState(false)
  const [error,      setError]      = useState('')
  const [removing,   setRemoving]   = useState(null)
  const [activePreset, setActivePreset] = useState(null)

  const fetchStatus = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/scanner/status`)
      if (r.ok) setStatus(await r.json())
    } catch (_) {}
  }, [])

  useEffect(() => {
    fetchStatus()
    const id = setInterval(fetchStatus, 8000)
    return () => clearInterval(id)
  }, [fetchStatus])

  async function addSymbol(sym = symbol, tf = timeframe, conf = minConf) {
    const s = sym.trim().toUpperCase()
    if (!s) { setError('Enter a symbol, e.g. PEPE/USDT'); return }
    if (!s.includes('/')) { setError('Format must be BASE/QUOTE, e.g. DOGE/USDT'); return }
    setAdding(true); setError('')
    try {
      const r = await fetch(`${API_BASE}/scanner/watch`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ asset_type: 'crypto', symbol: s, timeframe: tf, min_conf: conf }),
      })
      if (!r.ok) { setError((await r.json()).detail ?? 'Failed to add'); return }
      setSymbol('')
      await fetchStatus()
    } catch (_) {
      setError('Network error')
    } finally {
      setAdding(false)
    }
  }

  async function removeSymbol(sym, tf) {
    const key = `${sym}::${tf}`
    setRemoving(key)
    try {
      await fetch(`${API_BASE}/scanner/watch?asset_type=crypto&symbol=${encodeURIComponent(sym)}&timeframe=${tf}`, {
        method: 'DELETE',
      })
      await fetchStatus()
    } finally {
      setRemoving(null)
    }
  }

  async function addPreset(label) {
    setActivePreset(label)
    const { symbols, conf } = TIER_PRESETS[label]
    for (const sym of symbols) {
      await addSymbol(sym, '5m', conf)
      await addSymbol(sym, '1h', conf + 2)
    }
    setActivePreset(null)
  }

  // Group watchlist by symbol
  const grouped = {}
  for (const key of (status?.symbols ?? [])) {
    const [, sym, tf] = key.split(':')  // "crypto:BTC/USDT:5m"
    if (!grouped[sym]) grouped[sym] = []
    grouped[sym].push(tf)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="w-[520px] max-h-[80vh] flex flex-col bg-ink-900 border border-ink-700 rounded-lg shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-ink-700 shrink-0">
          <div className="flex items-center gap-2">
            <Radio size={13} className="text-cns" />
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#e8e8e8]">
              Watchlist Manager
            </span>
            {status && (
              <span className={`text-[9px] font-bold ml-1 ${statusColor(status.running)}`}>
                {status.running ? '● LIVE' : '○ STOPPED'}
              </span>
            )}
          </div>
          <button onClick={onClose} className="text-ink-500 hover:text-ink-300 transition-colors">
            <X size={14} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">

          {/* Quick-add presets */}
          <div className="px-4 pt-3 pb-2 border-b border-ink-700">
            <div className="text-[9px] font-bold text-ink-400 uppercase tracking-widest mb-2">
              Quick-Add Tiers
            </div>
            <div className="flex gap-2 flex-wrap">
              {Object.keys(TIER_PRESETS).map(label => (
                <button
                  key={label}
                  onClick={() => addPreset(label)}
                  disabled={activePreset !== null}
                  className="text-[10px] font-semibold px-2.5 py-1 rounded border border-cns-border bg-cns-dim text-cns hover:bg-cns/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {activePreset === label ? 'Adding…' : `+ ${label}`}
                </button>
              ))}
            </div>
          </div>

          {/* Manual add */}
          <div className="px-4 py-3 border-b border-ink-700">
            <div className="text-[9px] font-bold text-ink-400 uppercase tracking-widest mb-2">
              Add Custom Symbol
            </div>
            <div className="flex gap-2">
              <input
                value={symbol}
                onChange={e => { setSymbol(e.target.value); setError('') }}
                onKeyDown={e => e.key === 'Enter' && addSymbol()}
                placeholder="e.g. PEPE/USDT"
                className="flex-1 bg-ink-800 border border-ink-600 rounded px-2.5 py-1.5 text-[11px] text-[#e8e8e8] placeholder-ink-500 focus:outline-none focus:border-cns transition-colors"
              />

              {/* Timeframe dropdown */}
              <div className="relative">
                <select
                  value={timeframe}
                  onChange={e => setTimeframe(e.target.value)}
                  className="appearance-none bg-ink-800 border border-ink-600 rounded px-2.5 py-1.5 pr-6 text-[11px] text-[#e8e8e8] focus:outline-none focus:border-cns cursor-pointer"
                >
                  {TIMEFRAMES.map(tf => <option key={tf} value={tf}>{tf}</option>)}
                </select>
                <ChevronDown size={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-500 pointer-events-none" />
              </div>

              <button
                onClick={() => addSymbol()}
                disabled={adding}
                className="flex items-center gap-1 px-3 py-1.5 rounded bg-cns hover:bg-cns-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-[11px] font-bold text-black"
              >
                <Plus size={11} />
                {adding ? '…' : 'Add'}
              </button>
            </div>

            {/* Confidence slider */}
            <div className="mt-2.5 flex items-center gap-3">
              <span className="text-[9px] text-ink-500 w-24 shrink-0">Min confidence</span>
              <input
                type="range" min={50} max={90} value={minConf}
                onChange={e => setMinConf(Number(e.target.value))}
                className="flex-1 accent-cns h-1"
              />
              <span className="text-[10px] font-bold text-cns w-8 text-right">{minConf}%</span>
            </div>

            {error && (
              <div className="mt-2 flex items-center gap-1.5 text-[10px] text-red-400">
                <AlertTriangle size={10} /> {error}
              </div>
            )}
          </div>

          {/* Current watchlist */}
          <div className="px-4 py-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[9px] font-bold text-ink-400 uppercase tracking-widest">
                Monitored Symbols
              </span>
              <span className="text-[9px] text-ink-500">
                {Object.keys(grouped).length} symbols · {status?.symbols?.length ?? 0} feeds
              </span>
            </div>

            {Object.keys(grouped).length === 0 && (
              <p className="text-[10px] text-ink-600 text-center py-4">
                No symbols watching yet. Add some above.
              </p>
            )}

            <div className="space-y-1">
              {Object.entries(grouped).map(([sym, tfs]) => (
                <div key={sym} className="flex items-center justify-between py-1.5 px-2 rounded bg-ink-800 border border-ink-700">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-cns shrink-0" />
                    <span className="text-[11px] font-bold text-[#e8e8e8]">{sym}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {tfs.sort().map(tf => (
                      <button
                        key={tf}
                        onClick={() => removeSymbol(sym, tf)}
                        disabled={removing === `${sym}::${tf}`}
                        title={`Remove ${sym} ${tf}`}
                        className="flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border border-ink-600 text-ink-400 hover:border-red-700 hover:text-red-400 disabled:opacity-40 transition-colors"
                      >
                        {removing === `${sym}::${tf}` ? '…' : tf}
                        <Trash2 size={8} className="ml-0.5" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer stats */}
        {status && (
          <div className="px-4 py-2 border-t border-ink-700 flex items-center justify-between shrink-0">
            <span className="text-[9px] text-ink-500">
              Scan interval: {status.scan_interval}s
            </span>
            <span className="text-[9px] text-ink-500">
              Total alerts fired: <span className="text-cns font-bold">{status.alerts_total}</span>
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
