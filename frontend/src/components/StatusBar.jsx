import { useTerminalStore } from '../store/terminalStore'
import { Wifi, WifiOff, Activity } from 'lucide-react'

export default function StatusBar() {
  const { lastTick, candles, signals, error, assetType, symbol, timeframe } = useTerminalStore()

  const lastTime = lastTick?.time
    ? new Date(lastTick.time * 1000).toLocaleTimeString()
    : '—'

  return (
    <footer className="flex items-center gap-3 px-4 py-1 border-t border-ink-700 bg-ink-900 text-[10px] text-ink-400 font-mono shrink-0">
      <div className="flex items-center gap-1.5">
        {error
          ? <><WifiOff size={9} className="text-red-500" /><span className="text-red-500">OFFLINE</span></>
          : <><span className="w-1.5 h-1.5 rounded-full bg-cns pulse-dot" /><span className="text-cns">LIVE</span></>
        }
      </div>

      <span className="text-ink-600">|</span>
      <span>{assetType.toUpperCase()} · <span className="text-[#e8e8e8]">{symbol}</span> · {timeframe}</span>
      <span className="text-ink-600">|</span>
      <span>CANDLES <span className="text-[#e8e8e8] tabular-nums">{candles.length}</span></span>
      <span>SIGNALS <span className="text-[#e8e8e8] tabular-nums">{signals.length}</span></span>

      {error && <span className="text-red-500 truncate max-w-xs">{error}</span>}

      <div className="ml-auto flex items-center gap-1.5">
        <Activity size={9} className="text-cns" />
        <span className="tabular-nums">{lastTime}</span>
      </div>
    </footer>
  )
}
