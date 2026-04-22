import { useEffect, useRef } from 'react'
import { createChart, ColorType, CrosshairMode } from 'lightweight-charts'
import { useTerminalStore } from '../store/terminalStore'
import { useWebSocket } from '../hooks/useWebSocket'

const CHART_THEME = {
  layout: {
    background: { type: ColorType.Solid, color: '#0a0a0a' },
    textColor: '#555555',
  },
  grid: {
    vertLines: { color: '#111111' },
    horzLines: { color: '#111111' },
  },
  crosshair: {
    mode: CrosshairMode.Normal,
    vertLine: { color: '#f97316', labelBackgroundColor: '#f97316' },
    horzLine: { color: '#f97316', labelBackgroundColor: '#f97316' },
  },
  rightPriceScale: { borderColor: '#1a1a1a' },
  timeScale: {
    borderColor: '#1a1a1a',
    timeVisible: true,
    secondsVisible: false,
  },
}

// Cap outlier volume bars at 3× the 95th-percentile so one giant spike
// doesn't crush the scale and make every other bar invisible.
function capVolume(candles) {
  if (candles.length < 5) return candles
  const sorted = [...candles].sort((a, b) => a.volume - b.volume)
  const p95    = sorted[Math.floor(sorted.length * 0.95)].volume
  const cap    = p95 * 3
  return candles.map(c => ({ ...c, volume: Math.min(c.volume, cap) }))
}

// Abbreviate pattern names for clean chart labels
const ABBREV_MAP = [
  ['Double Bottom',                   '2Btm'],
  ['Double Top',                      '2Top'],
  ['Market Structure Shift — Bullish','MSS↑'],
  ['Market Structure Shift — Bearish','MSS↓'],
  ['EMA 9/21 — Golden Cross',         'EMA↑'],
  ['EMA 9/21 — Death Cross',          'EMA↓'],
  ['BB Squeeze Breakout',             'BBsqz'],
  ['RSI Divergence — Bullish',        'RSI↑'],
  ['RSI Divergence — Bearish',        'RSI↓'],
  ['VWAP Reclaim',                    'VWAP↑'],
  ['VWAP Rejection',                  'VWAP↓'],
  ['Resistance Zone',                 'ResZn'],
]

function abbrev(pattern) {
  for (const [key, short] of ABBREV_MAP) {
    if (pattern.startsWith(key)) return short
  }
  return pattern.slice(0, 5)
}

export default function PriceChart() {
  const containerRef = useRef(null)
  const chartRef     = useRef(null)
  const candleRef    = useRef(null)
  const volumeRef    = useRef(null)
  const volCapRef    = useRef(Infinity)

  const { candles, signals, assetType, symbol, timeframe, setLastTick } = useTerminalStore()

  // ── Init chart ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return

    const chart = createChart(containerRef.current, {
      ...CHART_THEME,
      width:  containerRef.current.offsetWidth,
      height: containerRef.current.offsetHeight,
    })

    const series = chart.addCandlestickSeries({
      upColor:         '#22c55e',
      downColor:       '#ef4444',
      borderUpColor:   '#22c55e',
      borderDownColor: '#ef4444',
      wickUpColor:     '#22c55e',
      wickDownColor:   '#ef4444',
    })

    const vol = chart.addHistogramSeries({
      priceFormat:      { type: 'volume' },
      priceScaleId:     'vol',
      lastValueVisible: false,
      priceLineVisible: false,
    })
    chart.priceScale('vol').applyOptions({
      scaleMargins: { top: 0.80, bottom: 0.02 },
      borderVisible: false,
    })

    chartRef.current  = chart
    candleRef.current = series
    volumeRef.current = vol

    const ro = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({
          width:  containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight,
        })
      }
    })
    ro.observe(containerRef.current)
    return () => { ro.disconnect(); chart.remove() }
  }, [])

  // ── Historical candles ────────────────────────────────────────────────
  useEffect(() => {
    if (!candleRef.current || !candles.length) return
    const capped = capVolume(candles)
    const sorted = [...candles].sort((a, b) => a.volume - b.volume)
    volCapRef.current = sorted[Math.floor(sorted.length * 0.95)].volume * 3

    // Use "%" scale for Polymarket probability charts
    candleRef.current.applyOptions({
      priceFormat: assetType === 'polymarket'
        ? { type: 'custom', formatter: v => v.toFixed(1) + '¢', minMove: 0.1 }
        : { type: 'price', precision: 2, minMove: 0.01 },
    })
    candleRef.current.setData(candles)
    volumeRef.current?.setData(capped.map(c => ({
      time:  c.time,
      value: c.volume,
      color: c.close >= c.open ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)',
    })))
    // Show the last 120 candles by default — prevents one big outlier candle
    // from dominating the visible range on initial load.
    const total = candles.length
    chartRef.current?.timeScale().setVisibleLogicalRange({
      from: Math.max(0, total - 120),
      to:   total + 2,
    })
  }, [candles])

  // ── Pattern markers — top signals, abbreviated, clean ─────────────────
  useEffect(() => {
    if (!candleRef.current) return
    if (!signals.length) { candleRef.current.setMarkers([]); return }

    // Keep only the top signals by confidence, max 18, deduplicated by time+direction
    const seen = new Set()
    const top = signals
      .filter(s => s.confidence >= 65)
      .sort((a, b) => b.confidence - a.confidence)
      .filter(s => {
        const key = `${s.time}:${s.direction}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 18)
      .sort((a, b) => a.time - b.time)

    candleRef.current.setMarkers(top.map(s => ({
      time:     s.time,
      position: s.direction === 'bullish' ? 'belowBar' : 'aboveBar',
      color:    s.direction === 'bullish' ? '#22c55e'  : '#ef4444',
      shape:    s.direction === 'bullish' ? 'arrowUp'  : 'arrowDown',
      text:     `${abbrev(s.pattern)} ${Math.round(s.confidence)}%`,
    })))
  }, [signals])

  // ── Live ticks ────────────────────────────────────────────────────────
  useWebSocket(assetType, symbol, timeframe, (tick) => {
    candleRef.current?.update(tick)
    volumeRef.current?.update({
      time:  tick.time,
      value: Math.min(tick.volume, volCapRef.current),
      color: tick.close >= tick.open ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)',
    })
    setLastTick(tick)
  })

  return (
    <div
      ref={containerRef}
      className="flex-1 min-h-0 rounded border border-ink-700 overflow-hidden"
    />
  )
}
