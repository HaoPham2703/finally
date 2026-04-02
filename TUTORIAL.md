# FinAlly — Hướng dẫn chạy

## Cách 1: Docker (Khuyến nghị)

### Chạy lần đầu

```bash
cd d:/Project/Seminar/Udemy/finally

# Build image và chạy container
# macOS / Linux:
./scripts/start_mac.sh

# Windows PowerShell:
.\scripts\start_windows.ps1
```

Mở trình duyệt: **http://localhost:8000**

### Dừng

```bash
# macOS / Linux:
./scripts/stop_mac.sh

# Windows PowerShell:
.\scripts\stop_windows.ps1
```

---

## Cách 2: Chạy trực tiếp (không Docker)

### 1. Backend (FastAPI)

```bash
cd d:/Project/Seminar/Udemy/finally/backend

# Cài dependencies
py -m uv sync --dev

# Tạo file .env nếu chưa có
echo "LLM_MOCK=true" > .env

# Chạy server
py -m uv run uvicorn app.main:app --reload --port 8000
```

Kiểm tra: mở `http://localhost:8000/docs` (Swagger UI)
http://localhost:8000/docs

### 2. Frontend (Next.js)

```bash
cd d:/Project/Seminar/Udemy/finally/frontend

# Cài dependencies (chỉ cần chạy 1 lần)
npm install

# Chạy dev server
npm run dev
```

Mở trình duyệt: **http://localhost:3000**

---

## Môi trường (.env)

Tạo file `.env` ở thư mục gốc `finally/`:

```bash
# dacdev.com API key cho AI chat
OPENAI_API_KEY=your-key-here

# Model (gpt-4o, gpt-4o-mini, Claude-chat, ...)
LLM_MODEL=gpt-4o

# Tùy chọn: Key Polygon.io cho dữ liệu thật (mặc định dùng simulator)
MASSIVE_API_KEY=

# Tùy chọn: Mock LLM (không cần API key, dùng cho test)
LLM_MOCK=false
```

| Biến | Mặc định | Mô tả |
|-------|---------|--------|
| `OPENAI_API_KEY` | — | Key dacdev.com cho AI chat |
| `LLM_MODEL` | `gpt-4o` | Model AI sử dụng |
| `MASSIVE_API_KEY` | rỗng | Key Polygon.io (để trống = dùng simulator) |
| `LLM_MOCK` | `false` | `true` = mock response, không cần API key |

---

## Các lệnh hữu ích

### Backend
```bash
# Test API trực tiếp
curl http://localhost:8000/health
curl http://localhost:8000/api/watchlist
curl http://localhost:8000/api/portfolio
curl http://localhost:8000/api/prices/latest

# Mua cổ phiếu
curl -X POST http://localhost:8000/api/portfolio/trade \
  -H "Content-Type: application/json" \
  -d '{"ticker":"AAPL","quantity":5,"side":"buy"}'
```

### Frontend
```bash
# Build production (tạo thư mục out/)
npm run build

# Fix ESLint
npm run lint
```

### Docker
```bash
# Xem container đang chạy
docker ps

# Xem logs
docker logs finally -f

# Reset dữ liệu (xóa DB)
docker exec finally rm -f /app/db/finally.db
```

---

## Cấu trúc thư mục quan trọng

```
finally/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI app + routers
│   │   ├── db.py            # SQLite database layer
│   │   ├── portfolio.py     # Portfolio & trade endpoints
│   │   ├── watchlist.py     # Watchlist endpoints
│   │   ├── chat.py          # AI chat endpoint
│   │   └── market/          # Market data (simulator + Massive API)
│   └── .env
├── frontend/
│   ├── app/
│   │   ├── page.tsx         # Main layout
│   │   └── globals.css      # Global styles
│   └── components/           # UI components (Chart, Heatmap, etc.)
├── scripts/
│   ├── start_mac.sh / start_windows.ps1
│   └── stop_mac.sh / stop_windows.ps1
├── Dockerfile
├── docker-compose.yml
└── db/                      # SQLite file tạo tự động khi chạy
```

---

## Xử lý lỗi thường gặp

### Lỗi `port already in use`
```bash
# Tìm và kill process đang dùng port 8000
# macOS/Linux:
lsof -ti:8000 | xargs kill

# Windows:
netstat -ano | findstr :8000
taskkill /PID <PID> /F
```

### Lỗi `OPENROUTER_API_KEY not set` khi chat
Thêm vào file `.env`:
```
OPENROUTER_API_KEY=your-key-here
```
Hoặc set mock mode:
```
LLM_MOCK=true
```

### Frontend không kết nối được backend
Kiểm tra `frontend/lib/api.ts` — đảm bảo `NEXT_PUBLIC_API_BASE` trỏ đúng port:
```typescript
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";
```

### Reset toàn bộ dữ liệu
```bash
# Xóa SQLite database (backend đang dừng)
rm d:/Project/Seminar/Udemy/finally/backend/finally.db

# Docker: xóa volume
docker volume rm finally_finally-db
```
