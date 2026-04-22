import { TIMEFRAMES, useTerminalStore } from '../store/terminalStore'

export default function TimeframeSelector({ onChange }) {
  const { timeframe } = useTerminalStore()

  return (
    <div className="flex items-center gap-px bg-ink-800 rounded border border-ink-600 p-0.5">
      {TIMEFRAMES.map((tf) => (
        <button
          key={tf.value}
          onClick={() => onChange(tf.value)}
          className={`
            px-2.5 py-1 rounded text-[11px] font-bold tracking-widest transition-all
            ${timeframe === tf.value
              ? 'bg-cns text-black shadow-sm'
              : 'text-ink-400 hover:text-[#e8e8e8] hover:bg-ink-700'
            }
          `}
        >
          {tf.label}
        </button>
      ))}
    </div>
  )
}
