# Stage 1: Build frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Python backend
FROM python:3.12-slim AS backend
WORKDIR /app

# Install uv
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

# Copy backend source
COPY backend/ ./backend/
WORKDIR /app/backend

# Install Python dependencies (including dev for tests)
RUN uv sync --no-install-project

# Copy frontend build into static serving directory
COPY --from=frontend-builder /app/frontend/out ./static

# Expose port
EXPOSE 8000

# Default command: run uvicorn
CMD ["uv", "run", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
