import { X, Bell, BellOff, BellRing, ExternalLink } from 'lucide-react'

export default function NotificationModal({ granted, onRequest, onClose }) {
  const status = typeof Notification === 'undefined'
    ? 'unsupported'
    : Notification.permission  // 'default' | 'granted' | 'denied'

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end pt-14 pr-4 pointer-events-none">
      <div className="w-72 bg-ink-900 border border-ink-700 rounded-lg shadow-2xl overflow-hidden pointer-events-auto">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-ink-700">
          <div className="flex items-center gap-2">
            {status === 'granted'
              ? <BellRing size={12} className="text-cns" />
              : <BellOff  size={12} className="text-ink-500" />
            }
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#e8e8e8]">
              Signal Notifications
            </span>
          </div>
          <button onClick={onClose} className="text-ink-500 hover:text-ink-300 transition-colors">
            <X size={12} />
          </button>
        </div>

        <div className="px-3 py-3 space-y-3">
          {status === 'granted' && (
            <>
              <div className="flex items-center gap-2 p-2 rounded bg-green-950/30 border border-green-900/40">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 shrink-0" />
                <span className="text-[10px] text-green-400 font-semibold">
                  Notifications are ON
                </span>
              </div>
              <p className="text-[10px] text-ink-400 leading-relaxed">
                You'll receive a push notification whenever the scanner detects
                a high-confidence signal on any watched symbol.
              </p>
            </>
          )}

          {status === 'default' && (
            <>
              <p className="text-[10px] text-ink-400 leading-relaxed">
                Get instant browser alerts when CNS Terminal detects a signal
                on BTC, ETH, PEPE, WIF, or any coin in your watchlist.
              </p>
              <button
                onClick={async () => { await onRequest(); onClose() }}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded bg-cns hover:bg-cns-hover transition-colors text-[11px] font-bold text-black"
              >
                <Bell size={11} />
                Enable Notifications
              </button>
            </>
          )}

          {status === 'denied' && (
            <>
              <div className="flex items-center gap-2 p-2 rounded bg-red-950/30 border border-red-900/40">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
                <span className="text-[10px] text-red-400 font-semibold">
                  Blocked by browser
                </span>
              </div>
              <p className="text-[10px] text-ink-400 leading-relaxed">
                Your browser has blocked notifications for this site.
                To fix it:
              </p>
              <ol className="text-[10px] text-ink-400 space-y-1 list-decimal list-inside">
                <li>Click the <span className="text-ink-200 font-semibold">lock icon</span> in your address bar</li>
                <li>Set <span className="text-ink-200 font-semibold">Notifications → Allow</span></li>
                <li>Reload the page</li>
              </ol>
            </>
          )}

          {status === 'unsupported' && (
            <p className="text-[10px] text-ink-400">
              Your browser doesn't support push notifications.
              Try Chrome or Edge for full alert support.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
