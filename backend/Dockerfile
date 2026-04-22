# ── Stage 1: dependency layer (cached unless requirements.txt changes) ──────
FROM python:3.12-slim AS deps

WORKDIR /install

COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install/pkg -r requirements.txt


# ── Stage 2: runtime image ────────────────────────────────────────────────
FROM python:3.12-slim

LABEL org.opencontainers.image.title="AI Quant Terminal"
LABEL org.opencontainers.image.version="1.0.0"

# Non-root user for security
RUN groupadd -r app && useradd -r -g app app

WORKDIR /app

# Copy installed packages from build stage
COPY --from=deps /install/pkg /usr/local

# Copy application source
COPY --chown=app:app . .

# Pre-create static directory (populated by frontend build at deploy time)
RUN mkdir -p static && chown app:app static

USER app

EXPOSE 8000

# Cloud platforms inject PORT; uvicorn reads it via Settings.effective_port
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

CMD ["python", "main.py"]
