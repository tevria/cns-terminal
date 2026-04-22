import { useEffect, useState } from 'react'
import { TrendingUp, TrendingDown, Activity, X } from 'lucide-react'

const DIR = {
  bullish: { Icon: TrendingUp,   color: 'text-green-400', border: 'border-green-900/50', bg: 'bg-green-950/30' },
  bearish: { Icon: TrendingDown, color: 'text-red-400',   border: 'border-red-900/50',   bg: 'bg-red-950/30'  },
  neutral: { Icon: Activity,     color: 'text-cns',       border: 'border-cns-border',    bg: 'bg-cns-dim'     },
}

const LIFETIME = 8000  // ms before auto-dismiss

export default function AlertToast({ alert, onDismiss }) {
  const [visible, setVisible] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    requestAnimationFrame(() => setVisible(true))
    const id = setTimeout(dismiss, LIFETIME)
    return () => clearTimeout(id)
  }, [])

  function dismiss() {
    setLeaving(true)
    setTimeout(onDismiss, 250)
  }

  const dir   = alert.signal?.direction ?? 'neutral'
  const style = DIR[dir] ?? DIR.neutral
  const { Icon } = style
  const conf  = Math.round(alert.signal?.confidence ?? 0)
  const confColor = conf >= 80 ? '#22c55e' : conf >= 65 ? '#f97316' : '#6b7280'

  return (
    <div
      className={`
        relative w-72 rounded border ${style.border} ${style.bg}
        backdrop-blur-sm shadow-2xl p-3
        transition-all duration-250
        ${visible && !leaving ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-8'}
      `}
    >
      {/* Auto-dismiss progress bar */}
      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-ink-700 rounded-b overflow-hidden">
        <div
          className="h-full bg-cns rounded-b"
          style={{
            animation: `shrink ${LIFETIME}ms linear forwards`,
          }}
        />
      </div>

      <div className="flex items-start gap-2">
        <Icon size={13} className={`mt-0.5 shrink-0 ${style.color}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className={`text-[10px] font-bold truncate ${style.color}`}>
              {alert.signal?.pattern}
            </span>
            <button
              onClick={dismiss}
              className="shrink-0 text-ink-500 hover:text-ink-300 transition-colors"
            >
              <X size={10} />
            </button>
          </div>
          <div className="text-[9px] text-ink-400 mt-0.5">
            {alert.symbol} · {alert.timeframe}
            <span className="text-ink-600 mx-1">·</span>
            <span style={{ color: confColor }} className="font-bold">{conf}%</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AlertToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null
  return (
    <div className="fixed bottom-4 right-4 flex flex-col gap-2 z-50">
      {toasts.map(t => (
        <AlertToast key={t.toastId} alert={t} onDismiss={() => onDismiss(t.toastId)} />
      ))}
    </div>
  )
}
