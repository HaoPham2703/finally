"""FinAlly backend application.

Exposes the FastAPI `app` instance for uvicorn to discover.
Static files are mounted at the root after all API routes are registered.
"""

from fastapi.staticfiles import StaticFiles
import os

# Import the fully-configured FastAPI app (includes all routers)
from .main import app, price_cache

# Mount static files after all API routes are registered.
# The static/ directory is copied here during the Docker build.
static_dir = os.path.join(os.path.dirname(__file__), "..", "static")
if os.path.isdir(static_dir):
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
