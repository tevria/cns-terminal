import { create } from 'zustand'

export const TIMEFRAMES = [
  { label: '1m',  value: '1m'  },
  { label: '5m',  value: '5m'  },
  { label: '15m', value: '15m' },
  { label: '1h',  value: '1h'  },
  { label: '4h',  value: '4h'  },
  { label: '1D',  value: '1D'  },
]

export const PRESETS = [
  { label: 'BTC/USDT', type: 'crypto',     symbol: 'BTC/USDT' },
  { label: 'ETH/USDT', type: 'crypto',     symbol: 'ETH/USDT' },
  { label: 'SOL/USDT', type: 'crypto',     symbol: 'SOL/USDT' },
  { label: 'AAPL',     type: 'stock',      symbol: 'AAPL'     },
  { label: 'NVDA',     type: 'stock',      symbol: 'NVDA'     },
  { label: 'SPY',      type: 'stock',      symbol: 'SPY'      },
]

export const useTerminalStore = create((set, get) => ({
  // Active asset
  assetType: 'crypto',
  symbol:    'BTC/USDT',
  timeframe: '5m',

  // Chart data
  candles:   [],
  signals:   [],
  stats:     null,
  isLoading: false,
  error:     null,

  // Live tick from WebSocket
  lastTick:  null,

  // Polymarket market browser + selected market metadata
  polyMarkets:        [],
  polyMarketsLoading: false,
  selectedMarket:     null,

  // Derived stats (computed from candles, updated on candle set)
  chartStats: null,

  // Actions
  setAsset: (assetType, symbol) =>
    set({ assetType, symbol, candles: [], signals: [], stats: null, error: null, lastTick: null,
          selectedMarket: assetType === 'polymarket' ? get().selectedMarket : null }),

  setTimeframe: (timeframe) =>
    set({ timeframe, candles: [], signals: [], stats: null, error: null }),

  setCandles: (candles) => {
    const chartStats = candles.length ? _deriveStats(candles) : null
    set({ candles, chartStats })
  },

  setSignals:  (signals)   => set({ signals }),
  setStats:    (stats)     => set({ stats }),
  setLoading:  (isLoading) => set({ isLoading }),
  setError:    (error)     => set({ error }),
  setLastTick: (lastTick)  => set({ lastTick }),

  setPolyMarkets:        (polyMarkets) => set({ polyMarkets }),
  setPolyMarketsLoading: (v)          => set({ polyMarketsLoading: v }),
  setSelectedMarket:     (m)          => set({ selectedMarket: m }),
}))

function _deriveStats(candles) {
  const highs  = candles.map(c => c.high)
  const lows   = candles.map(c => c.low)
  const vols   = candles.map(c => c.volume)
  const first  = candles[0]
  const last   = candles[candles.length - 1]
  const change = last.close - first.open
  return {
    price:      last.close,
    open:       first.open,
    high:       Math.max(...highs),
    low:        Math.min(...lows),
    volume:     vols.reduce((a, b) => a + b, 0),
    change,
    changePct:  first.open ? (change / first.open) * 100 : 0,
  }
}
