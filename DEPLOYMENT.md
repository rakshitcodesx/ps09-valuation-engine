# VALUATION // ENGINE (PS-09) — Deployment Guide

## Overview

This document outlines the deployment setup for the VALUATION // ENGINE, a dual-method phone valuation system with live Amazon India scraping, 80% confidence bands, factor attribution, deal checking, sell/hold signals, and HTML report export.

---

## Backend Deployment

### Prerequisites

- Python 3.11+ (for local testing)
- Docker & Docker Compose (for containerized deployment)
- Port availability: 8000 (default) or configurable via `PORT` env var

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8000` | Backend service port |
| `CORS_ORIGINS` | `*` | Comma-separated list of allowed CORS origins (e.g., `https://app.example.com,https://staging.example.com`) |

### Local Development

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
PORT=8000 CORS_ORIGINS="http://localhost:5173" python3 -m uvicorn main:app --reload
```

### Docker Container

**Build:**
```bash
cd backend
docker build -t valuation-engine-api:latest .
```

**Run (local):**
```bash
docker run -d \
  -p 8000:8000 \
  -e PORT=8000 \
  -e CORS_ORIGINS="http://localhost:5173" \
  --name valuation-api \
  valuation-engine-api:latest
```

**Run (production):**
```bash
docker run -d \
  -p 8000:8000 \
  -e PORT=8000 \
  -e CORS_ORIGINS="https://app.example.com,https://staging.example.com" \
  -v /data/valuation-engine:/app/data \
  --restart unless-stopped \
  --name valuation-api \
  valuation-engine-api:latest
```

### Health Check

```bash
curl http://localhost:8000/health
# Returns: {"status": "ok", "mode": "live"}
```

### Key Files

- **`main.py`** — FastAPI application with CORS middleware, environment config
- **`estimator.py`** — Core dual-method valuation engine (Ridge Linear + Log-Depreciation)
- **`schemas.py`** — Pydantic request/response models
- **`sales_router.py`** — Live Amazon India scraping endpoints
- **`requirements.txt`** — Python dependencies
- **`Dockerfile`** — Container configuration with health checks

### Data Directory

The backend automatically creates a `data/` directory to cache:
- `scraped_sales.json` — most recent scraped listings from Amazon India

---

## Frontend Deployment

### Prerequisites

- Node.js 18+ and npm
- Environment configuration for backend URL

### Environment Configuration

Create `.env` file in `frontend/` directory:

```bash
# For local development (default)
VITE_BACKEND_URL=http://localhost:8000

# For production staging
VITE_BACKEND_URL=https://api-staging.example.com

# For production
VITE_BACKEND_URL=https://api.valuation-engine.example.com
```

**Example `.env.example` is included.**

### Build for Production

```bash
cd frontend
npm install
npm run build
```

Output: `dist/` directory (318.70 KB gzipped) ready for deployment to:
- Static file hosts (Netlify, Vercel, AWS S3 + CloudFront)
- Application servers (nginx, Apache)
- Docker container

### Local Development

```bash
cd frontend
npm install
npm run dev
# Opens http://localhost:5173
```

### Docker Frontend (Optional)

```dockerfile
FROM node:18-alpine as build
WORKDIR /app
COPY package*.json .
RUN npm ci
COPY . .
ARG VITE_BACKEND_URL=http://api:8000
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

### Key Files

- **`src/lib/api.js`** — Backend API client using `import.meta.env.VITE_BACKEND_URL`
- **`src/lib/localEstimator.js`** — Dual-method valuation (mirrors backend)
- **`src/components/DepreciationForecast.jsx`** — 12M depreciation + sell/hold signal
- **`src/components/SalesAndListingPanel.jsx`** — Deal checker + export button
- **`src/lib/reportGenerator.js`** — HTML certificate export
- **`src/components/TelemetryStrip.jsx`** — Confidence band display
- **`.env.example`** — Environment template

---

## Full-Stack Deployment Example (Docker Compose)

```yaml
version: '3.8'

services:
  api:
    build:
      context: ./backend
    ports:
      - "8000:8000"
    environment:
      PORT: 8000
      CORS_ORIGINS: "http://localhost:5173,https://app.example.com"
    volumes:
      - ./backend/data:/app/data
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 5s

  web:
    build:
      context: ./frontend
      args:
        VITE_BACKEND_URL: "http://api:8000"
    ports:
      - "80:80"
    depends_on:
      - api
    restart: unless-stopped

volumes:
  data:
```

**Run:**
```bash
docker-compose up -d
```

---

## Features Preserved for Deployment

✅ **Live Amazon India Scraping**
- `/api/sales` — cached listings
- `/api/sales/refresh` — fresh scrape (60s timeout)
- Scrapes condition/battery/age via DOM parsing

✅ **Dual-Method Valuation**
- Method A: Ridge Linear regression (L2 regularization)
- Method B: Log-Depreciation + nearest comps
- Returns ensemble (average) of both methods

✅ **80% Confidence Band**
- `price_low`, `price_high` based on residual standard error
- Included in `/api/estimate` response

✅ **Factor Attribution**
- Rupee deltas vs. comp median: age, storage, condition, battery
- Included in `/api/estimate` response
- Rendered as waterfall chart in UI

✅ **Deal Checker**
- Real-time verdict: GREAT DEAL (≤-8%), FAIR MARKET (±8%), OVERPRICED (≥+8%)
- Integrated into target phone panel

✅ **Sell/Hold Signal**
- 3-month value bleed calculation
- Verdict: SELL NOW (≥2.2%/mo), SELL SOON (1.2–2.2%), HOLD (<1.2%)

✅ **HTML Report Export**
- Self-contained certificate with all valuation details
- Downloads as `valuation-report-YYYY-MM-DD.html`

---

## Verification Checklist

- [ ] Backend `main.py` reads `PORT` and `CORS_ORIGINS` from env
- [ ] Backend creates `data/` directory automatically
- [ ] Frontend `.env` file configured with `VITE_BACKEND_URL`
- [ ] `npm run build` produces `dist/` without errors
- [ ] `npm run lint` returns 0 errors, 0 warnings
- [ ] Backend imports all pass syntax checks
- [ ] Dockerfile builds successfully
- [ ] All existing features (scraping, dual methods, confidence band, attribution, deal checker, sell/hold, report export) working

---

## Troubleshooting

### Backend Issues

**502 Bad Gateway or connection refused:**
- Check `PORT` is exposed correctly
- Verify `CORS_ORIGINS` includes frontend origin
- Check backend logs: `docker logs valuation-api`

**Scraping returns no results:**
- Amazon India may have rate-limited or changed page structure
- Fallback to default comps is automatic
- Check `data/scraped_sales.json` for cache

**CORS errors in browser:**
- Ensure `CORS_ORIGINS` includes the frontend URL (without trailing slash)
- Test: `curl -H "Origin: https://app.example.com" http://localhost:8000/health`

### Frontend Issues

**API calls fail (404 / 500):**
- Verify `VITE_BACKEND_URL` in browser console (DevTools → Network tab)
- Check backend is running: `curl http://backend:8000/health`

**Build errors:**
- Clear node_modules: `rm -rf node_modules package-lock.json && npm install`
- Rebuild: `npm run build`

---

## Security Recommendations

1. **Backend:**
   - Use `CORS_ORIGINS` to restrict to your frontend domain in production
   - Run behind HTTPS reverse proxy (nginx, Cloudflare)
   - Set environment variables securely (secrets manager, not in code)

2. **Frontend:**
   - Use `VITE_BACKEND_URL` to point to HTTPS backend in production
   - Serve over HTTPS
   - Add CSP headers to prevent XSS

3. **Data:**
   - Regularly backup `data/` directory (contains cached scrapes)
   - Use read-only file systems where possible

---

## Support

For issues or questions:
- Check backend logs: `docker logs <container_id>`
- Check frontend console: Browser DevTools
- Review error details in `/api/estimate` response `errors` and `warnings` fields

