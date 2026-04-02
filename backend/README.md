# FinAlly Backend

FastAPI backend for the FinAlly AI Trading Workstation.

## Structure

- `app/` - Application code
  - `main.py` - FastAPI app entrypoint and API routes
  - `market/` - Market data subsystem
    - `models.py` - PriceUpdate dataclass
    - `cache.py` - Thread-safe price cache
    - `interface.py` - MarketDataSource abstract interface
    - `simulator.py` - GBM-based market simulator
    - `massive_client.py` - Massive/Polygon.io API client
    - `factory.py` - Data source factory
    - `stream.py` - SSE streaming endpoint
    - `seed_prices.py` - Default ticker prices and parameters
- `tests/` - Unit and integration tests

## Run API Locally

```bash
cd backend
py -m uv sync --dev
py -m uv run uvicorn app.main:app --reload --port 8000
```

Open:
- Swagger UI: http://localhost:8000/docs
- Healthcheck: http://localhost:8000/health
- Latest prices: http://localhost:8000/api/prices/latest
- SSE stream: http://localhost:8000/api/stream/prices

## API Endpoints

- `GET /health`
- `GET /api/watchlist`
- `POST /api/watchlist/{ticker}`
- `DELETE /api/watchlist/{ticker}`
- `GET /api/prices/latest`
- `GET /api/stream/prices` (SSE)

## Tests

```bash
cd backend
py -m uv sync --dev
py -m uv run pytest -v
```
