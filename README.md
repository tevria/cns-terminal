# AI Quant Terminal

Unified trading terminal — Stocks, Crypto, Polymarket prediction markets.

## Stack
- **Frontend**: React + Vite + Tailwind + TradingView Lightweight Charts + Zustand
- **Backend**: FastAPI + yfinance + ccxt + Polymarket Gamma API

---

## Quick Start

### 1 — Backend

```bash
cd backend
pip install -r requirements.txt
python main.py
# API runs at http://localhost:8000
```

### 2 — Frontend (new terminal)

```bash
cd frontend
npm install
npm run dev
# UI runs at http://localhost:5173
```

### 3 — Use It

Open `http://localhost:5173`. Click the asset selector → pick a preset or type a custom symbol → hit **Analyze**.

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/analyze/{type}/{symbol}` | OHLCV + pattern signals |
| GET | `/markets/polymarket` | Active Polymarket markets |
| WS  | `/ws/{type}/{symbol}` | Live tick stream |

`type` = `stock` · `crypto` · `polymarket`

**Examples**
```
GET /analyze/stock/AAPL
GET /analyze/crypto/BTC%2FUSDT
GET /analyze/polymarket/<token_id>
WS  /ws/crypto/BTC%2FUSDT
```

---

## Polymarket

1. Go to `https://polymarket.com` and open any market.
2. Grab the `clobTokenId` from the URL or the Gamma API response at `/markets/polymarket`.
3. Paste the token ID into the custom symbol input, select type **Polymarket**.

---

## Patterns Detected

| Pattern | Signal |
|---------|--------|
| Double Bottom | Bullish reversal |
| Resistance Zone (multi-tap) | Bearish overhead supply |
| Market Structure Shift (MSS) | Trend direction change |

Each signal includes a **confidence score** (0–100) derived from volume weight or price momentum.
