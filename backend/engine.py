"""
Quantitative Pattern Recognition Engine.

All computations are vectorized (NumPy / Pandas).  Each detector returns a
list of Signal-compatible dicts.  The public `analyze()` function runs the
full suite and returns candles + ranked signals.

Patterns implemented
────────────────────
  Structural  : Pivot Highs/Lows, Double Bottom/Top, Resistance Zones,
                Market Structure Shift (MSS)
  Momentum    : RSI Divergence (bullish + bearish), EMA Cross (9/21)
  Volatility  : Bollinger Band Squeeze Breakout
  Institutional: VWAP Reclaim / Rejection (volume-based assets only)

Confidence scoring
──────────────────
  Each detector emits a raw confidence [0,1].  `_score()` blends:
    • pattern_quality (0.50 weight) — how clean the structure is
    • volume_factor   (0.30 weight) — volume vs. 20-bar average
    • rsi_alignment   (0.20 weight) — momentum agrees with direction
  Final output is clamped to [0, 100] and rounded to one decimal.
"""

import numpy as np
import pandas as pd


# ---------------------------------------------------------------------------
# Technical indicator primitives
# ---------------------------------------------------------------------------

def _ema(series: pd.Series, period: int) -> pd.Series:
    return series.ewm(span=period, adjust=False, min_periods=period).mean()


def _rsi(close: pd.Series, period: int = 14) -> pd.Series:
    delta    = close.diff()
    gain     = delta.clip(lower=0)
    loss     = (-delta).clip(lower=0)
    avg_gain = gain.ewm(com=period - 1, min_periods=period).mean()
    avg_loss = loss.ewm(com=period - 1, min_periods=period).mean()
    rs       = avg_gain / avg_loss.replace(0, np.nan)
    return (100 - 100 / (1 + rs)).round(2)


def _vwap(df: pd.DataFrame) -> pd.Series:
    tp = (df["high"] + df["low"] + df["close"]) / 3
    return (tp * df["volume"]).cumsum() / df["volume"].cumsum().replace(0, np.nan)


def _bollinger(close: pd.Series, period: int = 20, width: float = 2.0):
    ma = close.rolling(period).mean()
    sd = close.rolling(period).std()
    return ma + width * sd, ma - width * sd


# ---------------------------------------------------------------------------
# Pivot detection
# ---------------------------------------------------------------------------

def _pivots(df: pd.DataFrame, window: int = 5) -> pd.DataFrame:
    roll = window * 2 + 1
    df["pivot_high"] = np.where(
        df["high"] == df["high"].rolling(roll, center=True).max(), df["high"], np.nan
    )
    df["pivot_low"] = np.where(
        df["low"] == df["low"].rolling(roll, center=True).min(), df["low"], np.nan
    )
    return df


# ---------------------------------------------------------------------------
# Confidence helpers
# ---------------------------------------------------------------------------

def _vol_factor(df: pd.DataFrame, ts) -> float:
    """Volume at `ts` relative to 20-bar mean.  Returns 0.5 when no volume."""
    if "volume" not in df.columns or df["volume"].sum() == 0:
        return 0.5
    vol_mean = df["volume"].rolling(20).mean()
    val      = vol_mean.loc[ts] if ts in vol_mean.index else np.nan
    if pd.isna(val) or val == 0:
        return 0.5
    return float(np.clip(df.loc[ts, "volume"] / val, 0, 3) / 3)


def _rsi_alignment(rsi_val: float, direction: str) -> float:
    """RSI agrees with direction → higher alignment score."""
    if pd.isna(rsi_val):
        return 0.5
    if direction == "bullish":
        return float(np.clip((50 - rsi_val) / 50, 0, 1)) if rsi_val < 50 else 0.3
    return float(np.clip((rsi_val - 50) / 50, 0, 1)) if rsi_val > 50 else 0.3


def _score(pattern_q: float, vol_f: float, rsi_a: float) -> float:
    raw = 0.50 * pattern_q + 0.30 * vol_f + 0.20 * rsi_a
    return round(float(np.clip(raw * 100, 0, 100)), 1)


# ---------------------------------------------------------------------------
# Pattern detectors
# ---------------------------------------------------------------------------

def detect_double_bottom(df: pd.DataFrame, tol: float = 0.015) -> list[dict]:
    df   = _pivots(df.copy())
    rsi  = _rsi(df["close"])
    lows = df["pivot_low"].dropna()
    idxs = lows.index.tolist()
    signals: list[dict] = []

    for i in range(1, len(idxs)):
        t1, t2 = idxs[i - 1], idxs[i]
        p1, p2 = lows.loc[t1], lows.loc[t2]
        if abs(p1 - p2) / max(float(p1), 1e-9) > tol:
            continue
        pq  = 1 - abs(p1 - p2) / max(float(p1), 1e-9) / tol
        vf  = _vol_factor(df, t2)
        ra  = _rsi_alignment(float(rsi.loc[t2]) if t2 in rsi.index else np.nan, "bullish")
        signals.append({
            "time":       int(t2),
            "pattern":    "Double Bottom",
            "direction":  "bullish",
            "price":      float(df.loc[t2, "close"]),
            "confidence": _score(pq, vf, ra),
        })
    return signals


def detect_double_top(df: pd.DataFrame, tol: float = 0.015) -> list[dict]:
    df    = _pivots(df.copy())
    rsi   = _rsi(df["close"])
    highs = df["pivot_high"].dropna()
    idxs  = highs.index.tolist()
    signals: list[dict] = []

    for i in range(1, len(idxs)):
        t1, t2 = idxs[i - 1], idxs[i]
        p1, p2 = highs.loc[t1], highs.loc[t2]
        if abs(p1 - p2) / max(float(p1), 1e-9) > tol:
            continue
        pq  = 1 - abs(p1 - p2) / max(float(p1), 1e-9) / tol
        vf  = _vol_factor(df, t2)
        ra  = _rsi_alignment(float(rsi.loc[t2]) if t2 in rsi.index else np.nan, "bearish")
        signals.append({
            "time":       int(t2),
            "pattern":    "Double Top",
            "direction":  "bearish",
            "price":      float(df.loc[t2, "close"]),
            "confidence": _score(pq, vf, ra),
        })
    return signals


def detect_resistance_zones(df: pd.DataFrame, tol: float = 0.012) -> list[dict]:
    df    = _pivots(df.copy())
    highs = df["pivot_high"].dropna()
    idxs  = highs.index.tolist()
    signals: list[dict] = []
    seen: set[int] = set()

    for i, ti in enumerate(idxs):
        if i in seen:
            continue
        level = float(highs.loc[ti])
        taps  = [i]
        for j in range(i + 1, len(idxs)):
            if abs(float(highs.loc[idxs[j]]) - level) / max(level, 1e-9) <= tol:
                taps.append(j)
                seen.add(j)
        if len(taps) >= 2:
            last_t = idxs[taps[-1]]
            signals.append({
                "time":       int(last_t),
                "pattern":    f"Resistance Zone ({len(taps)}-tap)",
                "direction":  "bearish",
                "price":      round(level, 4),
                "confidence": _score(min(1.0, len(taps) * 0.3), _vol_factor(df, last_t), 0.6),
                "details":    {"level": round(level, 4), "taps": len(taps)},
            })
    return signals


def detect_mss(df: pd.DataFrame) -> list[dict]:
    """Market Structure Shift: close breaks through the most recent swing extreme."""
    df     = _pivots(df.copy())
    rsi    = _rsi(df["close"])
    signals: list[dict] = []
    r_high = r_low = None

    for ts, row in df.iterrows():
        if not np.isnan(row.get("pivot_high", np.nan)):
            r_high = float(row["pivot_high"])
        if not np.isnan(row.get("pivot_low", np.nan)):
            r_low = float(row["pivot_low"])

        if r_high and float(row["close"]) > r_high:
            ra = _rsi_alignment(float(rsi.loc[ts]) if ts in rsi.index else np.nan, "bullish")
            signals.append({
                "time":       int(ts),
                "pattern":    "Market Structure Shift — Bullish",
                "direction":  "bullish",
                "price":      float(row["close"]),
                "confidence": _score(0.75, _vol_factor(df, ts), ra),
            })
            r_high = None

        if r_low and float(row["close"]) < r_low:
            ra = _rsi_alignment(float(rsi.loc[ts]) if ts in rsi.index else np.nan, "bearish")
            signals.append({
                "time":       int(ts),
                "pattern":    "Market Structure Shift — Bearish",
                "direction":  "bearish",
                "price":      float(row["close"]),
                "confidence": _score(0.75, _vol_factor(df, ts), ra),
            })
            r_low = None

    return signals


def detect_rsi_divergence(df: pd.DataFrame) -> list[dict]:
    """
    Bullish divergence : price lower-low  + RSI higher-low  (RSI < 45)
    Bearish divergence : price higher-high + RSI lower-high (RSI > 55)
    """
    if len(df) < 30:
        return []
    df   = _pivots(df.copy())
    rsi  = _rsi(df["close"])
    signals: list[dict] = []

    low_idx  = df["pivot_low"].dropna().index.tolist()
    high_idx = df["pivot_high"].dropna().index.tolist()

    for i in range(1, len(low_idx)):
        t1, t2 = low_idx[i - 1], low_idx[i]
        if t1 not in rsi.index or t2 not in rsi.index:
            continue
        p1, p2 = float(df.loc[t1, "low"]),   float(df.loc[t2, "low"])
        r1, r2 = float(rsi.loc[t1]),          float(rsi.loc[t2])
        if pd.isna(r1) or pd.isna(r2):
            continue
        if p2 < p1 and r2 > r1 and r2 < 45:
            divergence_strength = min(1.0, (r2 - r1) / 20 + (p1 - p2) / max(p1, 1e-9) * 5)
            signals.append({
                "time":       int(t2),
                "pattern":    "RSI Divergence — Bullish",
                "direction":  "bullish",
                "price":      float(df.loc[t2, "close"]),
                "confidence": _score(divergence_strength, _vol_factor(df, t2), 0.8),
                "details":    {"rsi": round(r2, 1), "prev_rsi": round(r1, 1)},
            })

    for i in range(1, len(high_idx)):
        t1, t2 = high_idx[i - 1], high_idx[i]
        if t1 not in rsi.index or t2 not in rsi.index:
            continue
        p1, p2 = float(df.loc[t1, "high"]),  float(df.loc[t2, "high"])
        r1, r2 = float(rsi.loc[t1]),          float(rsi.loc[t2])
        if pd.isna(r1) or pd.isna(r2):
            continue
        if p2 > p1 and r2 < r1 and r2 > 55:
            divergence_strength = min(1.0, (r1 - r2) / 20 + (p2 - p1) / max(p1, 1e-9) * 5)
            signals.append({
                "time":       int(t2),
                "pattern":    "RSI Divergence — Bearish",
                "direction":  "bearish",
                "price":      float(df.loc[t2, "close"]),
                "confidence": _score(divergence_strength, _vol_factor(df, t2), 0.8),
                "details":    {"rsi": round(r2, 1), "prev_rsi": round(r1, 1)},
            })

    return signals


def detect_ema_cross(df: pd.DataFrame, fast: int = 9, slow: int = 21) -> list[dict]:
    if len(df) < slow + 5:
        return []
    rsi        = _rsi(df["close"])
    fast_ema   = _ema(df["close"], fast)
    slow_ema   = _ema(df["close"], slow)
    cross_up   = (fast_ema > slow_ema) & (fast_ema.shift(1) <= slow_ema.shift(1))
    cross_down = (fast_ema < slow_ema) & (fast_ema.shift(1) >= slow_ema.shift(1))
    signals: list[dict] = []

    for ts in df.index[cross_up.fillna(False)]:
        ra = _rsi_alignment(float(rsi.loc[ts]) if ts in rsi.index else np.nan, "bullish")
        signals.append({
            "time":       int(ts),
            "pattern":    f"EMA {fast}/{slow} — Golden Cross",
            "direction":  "bullish",
            "price":      float(df.loc[ts, "close"]),
            "confidence": _score(0.70, _vol_factor(df, ts), ra),
            "details":    {"fast_ema": round(float(fast_ema.loc[ts]), 4),
                           "slow_ema": round(float(slow_ema.loc[ts]), 4)},
        })

    for ts in df.index[cross_down.fillna(False)]:
        ra = _rsi_alignment(float(rsi.loc[ts]) if ts in rsi.index else np.nan, "bearish")
        signals.append({
            "time":       int(ts),
            "pattern":    f"EMA {fast}/{slow} — Death Cross",
            "direction":  "bearish",
            "price":      float(df.loc[ts, "close"]),
            "confidence": _score(0.70, _vol_factor(df, ts), ra),
            "details":    {"fast_ema": round(float(fast_ema.loc[ts]), 4),
                           "slow_ema": round(float(slow_ema.loc[ts]), 4)},
        })

    return signals


def detect_bb_squeeze(df: pd.DataFrame) -> list[dict]:
    """
    Bollinger Band squeeze: band-width falls below its 50-bar mean,
    then expands → volatility breakout signal.
    """
    if len(df) < 55:
        return []
    upper, lower = _bollinger(df["close"])
    mid          = df["close"].rolling(20).mean()
    bw           = (upper - lower) / mid.replace(0, np.nan)
    bw_avg       = bw.rolling(50).mean()
    squeeze      = bw < bw_avg * 0.75
    expansion    = (bw > bw_avg) & squeeze.shift(1).fillna(False)
    rsi          = _rsi(df["close"])
    signals: list[dict] = []

    for ts in df.index[expansion]:
        row       = df.loc[ts]
        direction = "bullish" if float(row["close"]) > float(row["open"]) else "bearish"
        ra        = _rsi_alignment(float(rsi.loc[ts]) if ts in rsi.index else np.nan, direction)
        signals.append({
            "time":       int(ts),
            "pattern":    "BB Squeeze Breakout",
            "direction":  direction,
            "price":      float(row["close"]),
            "confidence": _score(0.72, _vol_factor(df, ts), ra),
            "details":    {"band_width": round(float(bw.loc[ts]), 4)},
        })
    return signals


def detect_vwap_signals(df: pd.DataFrame) -> list[dict]:
    """
    VWAP signals — three distinct setups, all volume-gated.

    1. VWAP Cross  : close crosses the VWAP line (momentum confirmation).
    2. VWAP Rejection (bearish): price was extended >1.5% above VWAP, high
       touches VWAP zone on a bearish candle — sellers defending VWAP.
    3. VWAP Bounce  (bullish): price was extended >1.5% below VWAP, low
       touches VWAP zone on a bullish candle — buyers defending VWAP.

    Skipped entirely when volume data is absent (Polymarket).
    """
    if "volume" not in df.columns or df["volume"].sum() == 0:
        return []
    if len(df) < 20:
        return []

    vwap_line = _vwap(df)
    rsi_vals  = _rsi(df["close"])
    close     = df["close"]
    signals: list[dict] = []

    # ── 1. VWAP Cross ──────────────────────────────────────────────────
    cross_up   = (close > vwap_line) & (close.shift(1) <= vwap_line.shift(1))
    cross_down = (close < vwap_line) & (close.shift(1) >= vwap_line.shift(1))

    for ts in df.index[cross_up.fillna(False)]:
        r = float(rsi_vals.loc[ts]) if ts in rsi_vals.index else np.nan
        signals.append({
            "time":       int(ts),
            "pattern":    "VWAP Cross — Bullish",
            "direction":  "bullish",
            "price":      float(close.loc[ts]),
            "confidence": _score(0.72, _vol_factor(df, ts), _rsi_alignment(r, "bullish")),
            "details":    {"vwap": round(float(vwap_line.loc[ts]), 4)},
        })

    for ts in df.index[cross_down.fillna(False)]:
        r = float(rsi_vals.loc[ts]) if ts in rsi_vals.index else np.nan
        signals.append({
            "time":       int(ts),
            "pattern":    "VWAP Cross — Bearish",
            "direction":  "bearish",
            "price":      float(close.loc[ts]),
            "confidence": _score(0.72, _vol_factor(df, ts), _rsi_alignment(r, "bearish")),
            "details":    {"vwap": round(float(vwap_line.loc[ts]), 4)},
        })

    # ── 2 & 3. VWAP Rejection / Bounce ─────────────────────────────────
    # Requires at least 3 prior bars to measure extension
    for i in range(3, len(df)):
        ts = df.index[i]
        v  = float(vwap_line.iloc[i])
        if v < 1e-9:
            continue

        c = float(df.iloc[i]["close"])
        o = float(df.iloc[i]["open"])
        h = float(df.iloc[i]["high"])
        l = float(df.iloc[i]["low"])
        r = float(rsi_vals.loc[ts]) if ts in rsi_vals.index else np.nan

        # Average deviation of the previous 3 closes from their VWAP
        prior_devs = [
            (float(close.iloc[i - j]) - float(vwap_line.iloc[i - j]))
            / max(float(vwap_line.iloc[i - j]), 1e-9) * 100
            for j in range(1, 4)
        ]
        avg_ext = sum(prior_devs) / 3
        curr_dev = (c - v) / v * 100

        # Bearish Rejection: was extended >1.5% above VWAP,
        #   current candle's HIGH touches VWAP zone (within 0.15%),
        #   candle closes bearish, close within 1% of VWAP
        if (avg_ext > 1.5
                and h >= v * 0.9985
                and c < o
                and abs(curr_dev) < 1.0):
            pq = min(1.0, avg_ext / 4)
            signals.append({
                "time":       int(ts),
                "pattern":    "VWAP Rejection",
                "direction":  "bearish",
                "price":      c,
                "confidence": _score(pq, _vol_factor(df, ts), _rsi_alignment(r, "bearish")),
                "details":    {"vwap": round(v, 4), "prior_ext_%": round(avg_ext, 2)},
            })

        # Bullish Bounce: was extended >1.5% below VWAP,
        #   current candle's LOW touches VWAP zone (within 0.15%),
        #   candle closes bullish, close within 1% of VWAP
        elif (avg_ext < -1.5
                and l <= v * 1.0015
                and c > o
                and abs(curr_dev) < 1.0):
            pq = min(1.0, abs(avg_ext) / 4)
            signals.append({
                "time":       int(ts),
                "pattern":    "VWAP Bounce",
                "direction":  "bullish",
                "price":      c,
                "confidence": _score(pq, _vol_factor(df, ts), _rsi_alignment(r, "bullish")),
                "details":    {"vwap": round(v, 4), "prior_ext_%": round(avg_ext, 2)},
            })

    return signals


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

def _compute_stats(candles: list[dict]) -> dict:
    if not candles:
        return {}
    opens  = [c["open"]  for c in candles]
    highs  = [c["high"]  for c in candles]
    lows   = [c["low"]   for c in candles]
    closes = [c["close"] for c in candles]
    vols   = [c["volume"] for c in candles]
    first_open  = opens[0]
    last_close  = closes[-1]
    change      = last_close - first_open
    change_pct  = (change / first_open * 100) if first_open else 0
    return {
        "first_open":   round(first_open,  6),
        "last_close":   round(last_close,  6),
        "period_high":  round(max(highs),  6),
        "period_low":   round(min(lows),   6),
        "total_volume": round(sum(vols),   2),
        "change":       round(change,      6),
        "change_pct":   round(change_pct,  2),
        "candle_count": len(candles),
    }


# ---------------------------------------------------------------------------
# Public interface
# ---------------------------------------------------------------------------

def analyze(candles: list[dict]) -> dict:
    """
    Run all pattern detectors on normalized OHLCV candles.
    Returns { candles, signals, stats }.
    Signals are sorted by time and deduplicated within a 3-bar window.
    """
    stats = _compute_stats(candles)

    if len(candles) < 20:
        return {"candles": candles, "signals": [], "stats": stats}

    df = pd.DataFrame(candles).set_index("time").astype(float)

    all_signals = (
        detect_double_bottom(df)
        + detect_double_top(df)
        + detect_resistance_zones(df)
        + detect_mss(df)
        + detect_rsi_divergence(df)
        + detect_ema_cross(df)
        + detect_bb_squeeze(df)
        + detect_vwap_signals(df)
    )

    # Sort by time, then deduplicate signals at the same timestamp
    all_signals.sort(key=lambda s: (s["time"], -s["confidence"]))
    seen: dict[int, set[str]] = {}
    deduped: list[dict] = []
    for sig in all_signals:
        bucket = sig["time"] // 60 * 60  # 1-minute bucket
        if bucket not in seen:
            seen[bucket] = set()
        key = f"{sig['pattern']}:{sig['direction']}"
        if key not in seen[bucket]:
            seen[bucket].add(key)
            deduped.append(sig)

    # Return the 60 highest-confidence signals
    deduped.sort(key=lambda s: -s["confidence"])
    top = sorted(deduped[:60], key=lambda s: s["time"])

    return {"candles": candles, "signals": top, "stats": stats}
