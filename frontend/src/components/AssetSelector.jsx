import { useState, useRef, useEffect } from 'react'
import { Search, ChevronDown } from 'lucide-react'
import { PRESETS, useTerminalStore } from '../store/terminalStore'
import { useMarketData } from '../hooks/useMarketData'

const TYPE_BADGE = {
  stock:      'text-blue-400   bg-blue-950/40   border-blue-800/50',
  crypto:     'text-[#f97316] bg-[rgba(249,115,22,0.12)] border-[rgba(249,115,22,0.35)]',
  polymarket: 'text-purple-400 bg-purple-950/40 border-purple-800/50',
}
const TYPE_LABELS = { stock: 'EQ', crypto: 'CRYPTO', polymarket: 'POLY' }

export default function AssetSelector({ onLoad }) {
  const { assetType, symbol, polyMarkets, polyMarketsLoading, setSelectedMarket } = useTerminalStore()
  const { loadPolyMarkets } = useMarketData()

  const [open,       setOpen]       = useState(false)
  const [tab,        setTab]        = useState('presets')
  const [customType, setCustomType] = useState('crypto')
  const [customSym,  setCustomSym]  = useState('')
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const h = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  function handlePreset(p) { onLoad(p.type, p.symbol); setOpen(false) }

  function handleCustom(e) {
    e.preventDefault()
    if (!customSym.trim()) return
    onLoad(customType, customSym.trim())
    setOpen(false)
  }

  function handlePolyTab() {
    setTab('poly')
    if (!polyMarkets.length) loadPolyMarkets(30)
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 px-3 py-1.5 rounded border border-ink-600 bg-ink-800 hover:bg-ink-700 transition-colors text-sm"
      >
        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${TYPE_BADGE[assetType]}`}>
          {TYPE_LABELS[assetType]}
        </span>
        <span className="font-semibold tracking-tight max-w-[120px] truncate text-[#e8e8e8]">{symbol}</span>
        <ChevronDown size={12} className="text-ink-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-80 rounded-lg border border-ink-600 bg-ink-900 shadow-2xl z-50 overflow-hidden">
          {/* Tabs */}
          <div className="flex border-b border-ink-700">
            {['presets', 'custom', 'poly'].map(t => (
              <button key={t}
                onClick={() => t === 'poly' ? handlePolyTab() : setTab(t)}
                className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-widest transition-colors
                  ${tab === t ? 'text-cns border-b-2 border-cns' : 'text-ink-400 hover:text-[#e8e8e8]'}`}
              >
                {t === 'poly' ? 'Polymarket' : t}
              </button>
            ))}
          </div>

          {tab === 'presets' && (
            <div className="p-2 flex flex-wrap gap-1">
              {PRESETS.map(p => (
                <button key={p.symbol} onClick={() => handlePreset(p)}
                  className={`text-xs px-2.5 py-1.5 rounded border transition-colors
                    ${assetType === p.type && symbol === p.symbol
                      ? 'bg-cns border-cns text-black font-bold'
                      : 'bg-ink-800 border-ink-600 text-[#e8e8e8] hover:border-cns hover:text-cns'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {tab === 'custom' && (
            <form onSubmit={handleCustom} className="p-3 space-y-2">
              <select value={customType} onChange={e => setCustomType(e.target.value)}
                className="w-full text-xs bg-ink-800 border border-ink-600 rounded px-2 py-1.5 text-[#e8e8e8] focus:border-cns focus:outline-none"
              >
                <option value="crypto">Crypto (e.g. BTC/USDT)</option>
                <option value="stock">Stock (e.g. AAPL)</option>
                <option value="polymarket">Polymarket token ID</option>
              </select>
              <div className="flex gap-1.5">
                <input value={customSym} onChange={e => setCustomSym(e.target.value)}
                  placeholder={customType === 'polymarket' ? '0x…token_id' : 'Symbol'}
                  className="flex-1 text-xs bg-ink-800 border border-ink-600 rounded px-2.5 py-1.5 text-[#e8e8e8] placeholder-ink-400 focus:outline-none focus:border-cns"
                />
                <button type="submit"
                  className="px-3 py-1.5 rounded bg-cns hover:bg-cns-hover transition-colors text-black font-bold"
                >
                  <Search size={12} />
                </button>
              </div>
            </form>
          )}

          {tab === 'poly' && (
            <div className="max-h-72 overflow-y-auto">
              {polyMarketsLoading && <div className="text-xs text-ink-400 text-center py-6">Loading markets…</div>}
              {!polyMarketsLoading && polyMarkets.map(m => (
                <button key={m.id}
                  onClick={() => { const tid = m.token_ids?.[0]; if (tid) { setSelectedMarket(m); onLoad('polymarket', tid); setOpen(false) } }}
                  className="w-full text-left px-3 py-2.5 border-b border-ink-800 hover:bg-ink-800 transition-colors"
                >
                  <p className="text-xs text-[#e8e8e8] leading-snug line-clamp-2">{m.question}</p>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-[10px] text-green-400">YES {(m.yes_price * 100).toFixed(0)}¢</span>
                    <span className="text-[10px] text-red-400">NO {(m.no_price * 100).toFixed(0)}¢</span>
                    {m.volume > 0 && <span className="text-[10px] text-ink-400 ml-auto">Vol ${(m.volume/1000).toFixed(0)}k</span>}
                  </div>
                </button>
              ))}
              {!polyMarketsLoading && !polyMarkets.length && (
                <p className="text-xs text-ink-400 text-center py-6">No markets returned.</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
