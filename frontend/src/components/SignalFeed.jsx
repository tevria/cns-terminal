import { useMemo } from 'react'
import { TrendingUp, TrendingDown, Activity } from 'lucide-react'
import { useTerminalStore } from '../store/terminalStore'

const DIR = {
  bullish: { Icon: TrendingUp,   color: 'text-green-400', bg: 'bg-green-950/20', border: 'border-green-900/30' },
  bearish: { Icon: TrendingDown, color: 'text-red-400',   bg: 'bg-red-950/20',   border: 'border-red-900/30'  },
  neutral: { Icon: Activity,     color: 'text-[#f97316]', bg: 'bg-[rgba(249,115,22,0.06)]', border: 'border-[rgba(249,115,22,0.2)]' },
}

function ConfBar({ v }) {
  const pct   = Math.round(v)
  const color = pct >= 80 ? '#22c55e' : pct >= 65 ? '#f97316' : '#404040'
  return (
    <div className="flex items-center gap-1.5 mt-1.5">
      <div className="flex-1 h-0.5 bg-ink-600 rounded-full overflow-hidden">
        <div style={{ width: `${pct}%`, background: color }} className="h-full rounded-full transition-all" />
      </div>
      <span style={{ color }} className="text-[9px] font-bold tabular-nums w-6 text-right">{pct}%</span>
    </div>
  )
}

function ts(unix) {
  return new Date(unix * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function SignalFeed() {
  const { signals, isLoading } = useTerminalStore()
  const list = useMemo(() => [...signals].reverse(), [signals])

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b border-ink-700 shrink-0">
        <span className="text-[9px] font-bold text-ink-400 uppercase tracking-widest">Signals</span>
        {signals.length > 0 && (
          <div className="flex items-center gap-2 text-[9px] font-bold">
            <span className="text-green-400">▲ {signals.filter(s => s.direction === 'bullish').length}</span>
            <span className="text-red-400">▼ {signals.filter(s => s.direction === 'bearish').length}</span>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {isLoading && (
          <div className="space-y-1 animate-pulse">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-14 rounded bg-ink-800 border border-ink-700" />
            ))}
          </div>
        )}

        {!isLoading && !list.length && (
          <div className="flex flex-col items-center justify-center h-28 text-center">
            <Activity size={18} className="text-ink-600 mb-2" />
            <p className="text-[10px] text-ink-500">No signals — load an asset.</p>
          </div>
        )}

        {list.map((s, i) => {
          const style = DIR[s.direction] ?? DIR.neutral
          const { Icon } = style
          return (
            <div key={`${s.time}-${i}`}
              className={`p-2 rounded border text-[10px] ${style.bg} ${style.border}`}
            >
              <div className="flex items-start gap-1.5">
                <Icon size={10} className={`mt-0.5 shrink-0 ${style.color}`} />
                <div className="flex-1 min-w-0">
                  <p className={`font-bold leading-tight ${style.color} truncate`}>{s.pattern}</p>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-ink-400">{ts(s.time)}</span>
                    <span className="text-ink-300 tabular-nums font-mono">
                      {typeof s.price === 'number' ? s.price.toLocaleString('en-US', { maximumFractionDigits: 2 }) : s.price}
                    </span>
                  </div>
                </div>
              </div>
              <ConfBar v={s.confidence} />
              {s.details && (
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                  {Object.entries(s.details).map(([k, v]) => (
                    <span key={k} className="text-[9px] text-ink-500">
                      {k}: <span className="text-ink-300">{typeof v === 'number' ? v.toFixed(2) : v}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
