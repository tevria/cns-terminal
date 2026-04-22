"""
Environment-driven configuration via pydantic-settings.
All fields are overridable via environment variables or .env file.
"""

import os
from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Server
    host: str = "0.0.0.0"
    port: int = 8000
    debug: bool = False
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # CORS — comma-separated origins, "*" allows all
    cors_origins: str = "*"

    # Cache TTLs (seconds)
    cache_ttl_stock: int = 60
    cache_ttl_crypto: int = 10
    cache_ttl_polymarket: int = 30

    # ccxt exchange to use for crypto data
    exchange_id: str = "binance"

    # Production static file serving
    serve_static: bool = True
    static_dir: str = "static"

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",")]

    @property
    def effective_port(self) -> int:
        """Honour the PORT env var set by cloud platforms (Render, Railway, Heroku)."""
        return int(os.environ.get("PORT", self.port))


@lru_cache
def get_settings() -> Settings:
    return Settings()
