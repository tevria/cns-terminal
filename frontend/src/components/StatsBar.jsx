import { useTerminalStore } from '../store/terminalStore'

function fmt(n, d = 2) {
  if (n == null || isNaN(n)) return '—'
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}
function fmtVol(n) {
  if (!n) return '—'
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'
  return n.toFixed(2)
}

export default function StatsBar() {
  const { chartStats, assetType, isLoading } = useTerminalStore()

  if (!chartStats) {
    return (
      <div className="flex items-center px-4 py-1.5 border-b border-ink-700 bg-ink-900 min-h-[44px]">
        <span className="text-xs text-ink-500">
          {isLoading ? 'Fetching live data…' : 'Select an asset and click Analyze'}
        </span>
      </div>
    )
  }

  const { price, change, changePct, high, low, volume } = chartStats
  const up   = change >= 0
  const isPoly = assetType === 'polymarket'

  const fmtPrice = (n) => isPoly ? n.toFixed(1) + '¢' : fmt(n, 2)

  return (
    <div className="flex items-center gap-5 px-4 py-1.5 border-b border-ink-700 bg-ink-900 overflow-x-auto shrink-0">
      {/* Live price */}
      <div className="flex items-baseline gap-2 shrink-0">
        <span className="text-lg font-bold tabular-nums text-[#e8e8e8]">{fmtPrice(price)}</span>
        <span className={`text-xs font-bold tabular-nums ${up ? 'text-green-400' : 'text-red-400'}`}>
          {up ? '+' : ''}{fmtPrice(change)}
          <span className="opacity-70 ml-1">({up ? '+' : ''}{changePct.toFixed(2)}%)</span>
        </span>
      </div>

      <div className="w-px h-5 bg-ink-600 shrink-0" />

      <div className="flex items-center gap-5 text-[11px]">
        <div className="flex flex-col">
          <span className="text-ink-400 uppercase tracking-widest text-[9px]">{isPoly ? 'High' : '24H High'}</span>
          <span className="text-green-400 font-semibold tabular-nums">{fmtPrice(high)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-ink-400 uppercase tracking-widest text-[9px]">{isPoly ? 'Low' : '24H Low'}</span>
          <span className="text-red-400 font-semibold tabular-nums">{fmtPrice(low)}</span>
        </div>
        {!isPoly && (
          <div className="flex flex-col">
            <span className="text-ink-400 uppercase tracking-widest text-[9px]">Volume</span>
            <span className="text-[#e8e8e8] font-semibold tabular-nums">{fmtVol(volume)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
