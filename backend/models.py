"""
Pydantic response models — single source of truth for API contracts.
"""

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Market data
# ---------------------------------------------------------------------------

class OHLCVCandle(BaseModel):
    time:   int
    open:   float
    high:   float
    low:    float
    close:  float
    volume: float


class Signal(BaseModel):
    time:       int
    pattern:    str
    direction:  Literal["bullish", "bearish", "neutral"]
    price:      float
    confidence: float = Field(ge=0, le=100)
    details:    Optional[dict[str, Any]] = None


class MarketStats(BaseModel):
    first_open:   float
    last_close:   float
    period_high:  float
    period_low:   float
    total_volume: float
    change:       float
    change_pct:   float
    candle_count: int


class AnalysisResponse(BaseModel):
    asset_type: str
    symbol:     str
    timeframe:  str
    candles:    list[OHLCVCandle]
    signals:    list[Signal]
    stats:      MarketStats


# ---------------------------------------------------------------------------
# Polymarket
# ---------------------------------------------------------------------------

class PolymarketMarket(BaseModel):
    id:          str
    question:    str
    slug:        Optional[str]   = None
    volume:      Optional[float] = None
    liquidity:   Optional[float] = None
    yes_price:   Optional[float] = None
    no_price:    Optional[float] = None
    end_date:    Optional[str]   = None
    active:      bool = True
    token_ids:   list[str] = Field(default_factory=list)


class OrderBookLevel(BaseModel):
    price: float
    size:  float


class OrderBook(BaseModel):
    token_id: str
    bids:     list[OrderBookLevel]
    asks:     list[OrderBookLevel]
    mid:      Optional[float] = None
    spread:   Optional[float] = None


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------

class WSMessage(BaseModel):
    type:    Literal["tick", "ping", "error"]
    payload: Optional[dict[str, Any]] = None
