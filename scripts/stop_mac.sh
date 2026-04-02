#!/bin/bash
set -e

echo "🛑 Stopping FinAlly..."
docker stop finally 2>/dev/null || true
docker rm finally 2>/dev/null || true
echo "✅ FinAlly stopped (data preserved in volume)"
