#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

echo "🔨 Building Docker image..."
docker build -t finally .

echo "🚀 Starting FinAlly..."
docker run -d \
  --name finally \
  -p 8000:8000 \
  --env-file .env \
  -v finally-db:/app/db \
  finally

echo ""
echo "✅ FinAlly is running at http://localhost:8000"
echo "📊 Open http://localhost:8000 in your browser"
echo ""
echo "To stop: ./scripts/stop_mac.sh"
