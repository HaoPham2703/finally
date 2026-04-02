"""API tests for app.main endpoints."""

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_health_ok() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_get_watchlist() -> None:
    response = client.get("/api/watchlist")
    assert response.status_code == 200
    data = response.json()
    assert "tickers" in data
    assert isinstance(data["tickers"], list)


def test_add_and_remove_watchlist_ticker() -> None:
    add_resp = client.post("/api/watchlist/AMD")
    assert add_resp.status_code == 200
    assert "AMD" in add_resp.json()["tickers"]

    remove_resp = client.delete("/api/watchlist/AMD")
    assert remove_resp.status_code == 200
    assert "AMD" not in remove_resp.json()["tickers"]


def test_latest_prices_shape() -> None:
    response = client.get("/api/prices/latest")
    assert response.status_code == 200
    data = response.json()
    assert "prices" in data
    assert isinstance(data["prices"], dict)
