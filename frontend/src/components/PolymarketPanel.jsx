import { useEffect, useState } from 'react'
import { useTerminalStore } from '../store/terminalStore'
import { API_BASE } from '../lib/api'

function fmt2(n) {
  if (n == null || isNaN(n)) return '—'
  return Number(n).toFixed(2)
}
function fmtBig(n) {
  if (!n) return '—'
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K'
  return '$' + n.toFixed(0)
}
function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function PolymarketPanel() {
  const { symbol, selectedMarket } = useTerminalStore()
  const [book, setBook] = useState(null)

  useEffect(() => {
    if (!symbol) return
    let cancelled = false

    async function fetchBook() {
      try {
        const r = await fetch(`${API_BASE}/orderbook/polymarket/${encodeURIComponent(symbol)}`)
        if (r.ok && !cancelled) setBook(await r.json())
      } catch (_) {}
    }

    fetchBook()
    const id = setInterval(fetchBook, 10_000)
    return () => { cancelled = true; clearInterval(id) }
  }, [symbol])

  const yes = selectedMarket ? selectedMarket.yes_price * 100 : book?.mid != null ? book.mid * 100 : null
  const no  = yes != null ? 100 - yes : null

  return (
    <div className="flex flex-col overflow-hidden">

      {/* ── Market question ────────────────────────────────────────────── */}
      <div className="px-3 pt-3 pb-2.5 border-b border-ink-700">
        <div className="flex items-center gap-1.5 mb-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
          <span className="text-[9px] font-bold text-ink-400 uppercase tracking-widest">Polymarket</span>
        </div>
        {selectedMarket ? (
          <p className="text-[11px] text-[#e8e8e8] leading-snug font-semibold line-clamp-3">
            {selectedMarket.question}
          </p>
        ) : (
          <p className="text-[11px] text-ink-500">Select a market from the asset picker.</p>
        )}
        {selectedMarket?.end_date && (
          <p className="text-[9px] text-ink-500 mt-1">
            Resolves: <span className="text-ink-300">{fmtDate(selectedMarket.end_date)}</span>
          </p>
        )}
      </div>

      {/* ── YES / NO probability bars ──────────────────────────────────── */}
      {yes != null && (
        <div className="px-3 py-2.5 border-b border-ink-700">
          <div className="text-[9px] font-bold text-ink-400 uppercase tracking-widest mb-2">Probability</div>

          {/* YES bar */}
          <div className="mb-2">
            <div className="flex justify-between mb-1">
              <span className="text-[10px] font-bold text-green-400">YES</span>
              <span className="text-[11px] font-bold text-green-400 tabular-nums">{yes.toFixed(1)}¢</span>
            </div>
            <div className="h-2 bg-ink-700 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-green-500 transition-all duration-500"
                style={{ width: `${yes}%` }}
              />
            </div>
          </div>

          {/* NO bar */}
          <div>
            <div className="flex justify-between mb-1">
              <span className="text-[10px] font-bold text-red-400">NO</span>
              <span className="text-[11px] font-bold text-red-400 tabular-nums">{no.toFixed(1)}¢</span>
            </div>
            <div className="h-2 bg-ink-700 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full bg-red-500 transition-all duration-500"
                style={{ width: `${no}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── Market stats ───────────────────────────────────────────────── */}
      {selectedMarket && (
        <div className="px-3 py-2.5 border-b border-ink-700">
          <div className="text-[9px] font-bold text-ink-400 uppercase tracking-widest mb-1.5">Market Stats</div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            {[
              ['Volume',    fmtBig(selectedMarket.volume)],
              ['Liquidity', fmtBig(selectedMarket.liquidity)],
            ].map(([label, value]) => (
              <div key={label}>
                <div className="text-[9px] text-ink-500">{label}</div>
                <div className="text-[11px] font-semibold text-[#e8e8e8] tabular-nums">{value}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Live orderbook ─────────────────────────────────────────────── */}
      {book && (
        <div className="px-3 py-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-bold text-ink-400 uppercase tracking-widest">Orderbook</span>
            {book.spread != null && (
              <span className="text-[9px] text-ink-500 tabular-nums">
                spread {(book.spread * 100).toFixed(2)}¢
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {/* Bids */}
            <div>
              <div className="text-[9px] text-green-500 font-bold mb-1">BIDS</div>
              {book.bids.slice(0, 5).map((b, i) => (
                <div key={i} className="flex justify-between text-[9px] tabular-nums mb-0.5">
                  <span className="text-green-400">{(b.price * 100).toFixed(1)}¢</span>
                  <span className="text-ink-400">{b.size.toFixed(0)}</span>
                </div>
              ))}
            </div>
            {/* Asks */}
            <div>
              <div className="text-[9px] text-red-500 font-bold mb-1">ASKS</div>
              {book.asks.slice(0, 5).map((a, i) => (
                <div key={i} className="flex justify-between text-[9px] tabular-nums mb-0.5">
                  <span className="text-red-400">{(a.price * 100).toFixed(1)}¢</span>
                  <span className="text-ink-400">{a.size.toFixed(0)}</span>
                </div>
              ))}
            </div>
          </div>

          {book.mid != null && (
            <div className="mt-2 text-center">
              <span className="text-[9px] text-ink-500">Mid </span>
              <span className="text-[10px] font-bold text-purple-400 tabular-nums">
                {(book.mid * 100).toFixed(2)}¢
              </span>
            </div>
          )}
        </div>
      )}

      {!selectedMarket && !book && (
        <div className="px-3 py-4 text-[10px] text-ink-600 text-center">
          Select a Polymarket contract to view live data.
        </div>
      )}
    </div>
  )
}
