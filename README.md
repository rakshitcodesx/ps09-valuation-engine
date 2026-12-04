# VALUATION // ENGINE (PS-09)

> **Used smartphone pricing intelligence with live Amazon India scraping, dual-method valuation, confidence bands, factor attribution, deal checking, and HTML certificate export.**

---

## Overview

VALUATION // ENGINE is a comprehensive used smartphone valuation system that combines real market data (Amazon India listings) with dual statistical methods to estimate fair market value. It provides explainable pricing decisions with confidence bands, feature attribution, deal-checking capabilities, and professional HTML reports.

### Key Capabilities

- **Live Amazon India Scraping** — Real phone listings with condition, battery, and age
- **Dual-Method Valuation** — Ridge Linear regression + Log-Depreciation + Comps ensemble
- **80% Confidence Band** — price_low and price_high with standard error calculation
- **Factor Attribution** — Rupee deltas for age, storage, condition, battery health
- **Deal Checker** — GREAT DEAL / FAIR MARKET / OVERPRICED verdicts
- **Sell/Hold Signal** — 3-month value bleed analysis with actionable recommendations
- **HTML Certificate Export** — Self-contained valuation report with all details

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                   Frontend (React + Vite)                   │
│  - Real-time valuation display                              │
│  - Confidence band visualization                            │
│  - Factor attribution waterfall                             │
│  - Deal checker                                              │
│  - Depreciation forecast + sell/hold signal                │
│  - HTML report export                                       │
└──────────────────────┬──────────────────────────────────────┘
                       │ /api/* (REST)
                       ↓
┌─────────────────────────────────────────────────────────────┐
│              Backend (FastAPI + Python)                      │
│  - Ridge Linear & Log-Depreciation estimators               │
│  - Confidence band computation                              │
│  - Factor attribution calculation                           │
│  - Live Amazon India scraping (beautifulsoup4 + httpx)     │
│  - Comps caching & fallback logic                          │
└──────────────────────┬──────────────────────────────────────┘
                       │ Cache & Live Data
                       ↓
        ┌──────────────────────────────┐
        │  backend/data/scraped_sales  │
        │  (Baseline comps included)   │
        └──────────────────────────────┘
```

---

## Quick Start

### Local Development

**Backend:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
PORT=8000 python3 -m uvicorn main:app --reload
# API: http://localhost:8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
# Web: http://localhost:5173
```

### Docker Compose (Full Stack)

```bash
docker-compose up -d
# API: http://localhost:8000
# Web: http://localhost
```

---

## Features

### 1. Live Amazon India Scraping

Fetches real used phone listings with automatic condition/battery/age extraction via DOM parsing.

**Endpoints:**
- `GET /api/sales` — Cached listings
- `POST /api/sales/refresh` — Fresh scrape (60s timeout)

### 2. Dual-Method Valuation

**Method A: Ridge Linear Regression**
- Pure linear combination of features (age, storage, condition, battery)
- L2 regularization prevents overfitting
- Interpretable coefficients

**Method B: Log-Depreciation + Comps**
- Exponential depreciation curve (non-linear)
- Blends with nearest neighbor comps (Gaussian kernel)
- Handles non-monotonic pricing better

**Ensemble:** Returns average of both methods for robust estimation

**Response:**
```json
{
  "valid": true,
  "method_a": { "estimated_price": 50255.54, "mae": 1883.55, ... },
  "method_b": { "estimated_price": 51441.54, "mae": 1154.59, ... },
  "comparison": { "agreement_level": "High Agreement", "pct_diff": 2.33, ... },
  "ensemble_price": 50848.54,
  "price_low": 42673.36,
  "price_high": 59023.72,
  "attribution": { ... }
}
```

### 3. Confidence Band (80%)

Computed from residual standard error across historical comps with sensible minimum spread.

- **Formula:** `SE = sqrt(residuals²) × z(0.80) ≈ 1.28`
- **Minimum floor:** 5% of ensemble price
- **Clamping:** `price_low >= 0`, `price_high > price_low`

### 4. Factor Attribution

Shows how each feature contributes (in rupees) to the final price.

```json
{
  "base_comp_inr": 42330.54,      // Median comp anchor
  "age_delta_inr": 3367.07,       // Age depreciation
  "storage_delta_inr": 3454.19,   // Storage premium
  "condition_delta_inr": -969.97, // Condition discount
  "battery_delta_inr": 2666.71    // Battery health premium
}
// Sum ≈ ensemble_price (rounded)
```

### 5. Deal Checker

Real-time verdict on any asking price vs. fair value.

- **GREAT DEAL** — ≤ 8% below fair value (green)
- **FAIR MARKET** — ±8% of fair value (amber)
- **OVERPRICED** — ≥ 8% above fair value (red)

### 6. Sell/Hold Signal

Analyzes 3-month value bleed (depreciation) to recommend timing.

- **SELL NOW** — ≥ 2.2% per month or ≥ ₹2,500/month
- **SELL SOON** — 1.2–2.2% per month
- **HOLD** — < 1.2% per month (plateau)

### 7. HTML Report Export

Self-contained certificate with all valuation details:
- Target phone specs
- Fair value summary (Ensemble + 80% range)
- Method A & B comparison
- Attribution breakdown
- 12-month depreciation forecast
- Comps pool table (all historical sales)
- Professional styling, print-ready

---

## Project Structure

```
ps09-valuation-engine/
├── backend/
│   ├── main.py                 # FastAPI app
│   ├── estimator.py            # Dual-method engine
│   ├── schemas.py              # Pydantic models
│   ├── sales_router.py         # Scraping endpoints
│   ├── scraper.py              # BeautifulSoup4 logic
│   ├── requirements.txt         # Python dependencies
│   ├── Dockerfile              # Container config
│   └── data/
│       ├── scraped_sales.json   # Cached comps (tracked)
│       └── .gitkeep
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── components/          # React components
│   │   ├── lib/                 # Utilities & helpers
│   │   ├── hooks/               # Custom React hooks
│   │   └── data/                # Sample data
│   ├── package.json
│   ├── vite.config.js
│   ├── Dockerfile              # Multi-stage container
│   ├── nginx.conf              # Production server
│   └── .env.example
│
├── docker-compose.yml          # Full-stack orchestration
├── DEPLOYMENT.md               # Comprehensive guide
├── DEPLOYMENT_CHECKLIST.md     # Verification
├── DEPLOYMENT_QUICK_START.md   # Quick reference
├── GITHUB_PUSH_SUMMARY.md      # Push details
└── README.md                   # This file
```

---

## Configuration

### Backend

**Environment Variables:**
- `PORT` — API port (default: `8000`)
- `CORS_ORIGINS` — Comma-separated CORS origins (default: `*`)

**Example:**
```bash
export PORT=8000
export CORS_ORIGINS="https://app.example.com,https://staging.example.com"
```

### Frontend

**Environment Variables:**
- `VITE_BACKEND_URL` — Backend API URL (default: `http://localhost:8000`)

**Example (.env):**
```
VITE_BACKEND_URL=https://api.valuation-engine.example.com
```

---

## Deployment

### Local Development
See "Quick Start" section above.

### Docker Compose
```bash
docker-compose up -d
```

### Cloud Platforms
- **Backend:** Heroku, Cloud Run, ECS, Lambda (with RDS/S3)
- **Frontend:** Vercel, Netlify, CloudFront + S3

**Complete guide:** See `DEPLOYMENT.md`

---

## API Endpoints

### Health & Defaults

- `GET /health` — Health check
- `GET /api/defaults` — Default comps + presets

### Valuation

- `POST /api/estimate` — Dual-method valuation

### Sales Data

- `GET /api/sales` — Cached listings
- `POST /api/sales/refresh` — Fresh Amazon scrape

---

## Design System

**Palette (Orbit Sage Daylight):**
- Glacier/Sage: `#A2C3CA`
- Obsidian: `#0E1113`
- Snow: `#E9EFEA`
- Border: `#C2D0C6`

**Components:**
- PixelCornerAccent — Corner flourish
- PixelSnow — Animated snow effect
- Responsive grid layouts
- Accessible color contrast

---

## Documentation

- **[DEPLOYMENT.md](./DEPLOYMENT.md)** — Complete deployment guide with examples
- **[DEPLOYMENT_CHECKLIST.md](./DEPLOYMENT_CHECKLIST.md)** — Feature verification checklist
- **[DEPLOYMENT_QUICK_START.md](./DEPLOYMENT_QUICK_START.md)** — Quick reference for common tasks
- **[GITHUB_PUSH_SUMMARY.md](./GITHUB_PUSH_SUMMARY.md)** — Git history and push details

---

## Development

### Backend Requirements
- Python 3.11+
- FastAPI, Uvicorn
- BeautifulSoup4, httpx

### Frontend Requirements
- Node.js 18+
- React 18+
- Vite, Tailwind CSS

### Testing

**Backend:**
```bash
cd backend
source venv/bin/activate
python3 -m pytest
```

**Frontend:**
```bash
cd frontend
npm run test
```

---

## Production Checklist

- [ ] Backend: Set `CORS_ORIGINS` to production frontend domain
- [ ] Frontend: Set `VITE_BACKEND_URL` to production backend
- [ ] Enable HTTPS for both backend and frontend
- [ ] Set up monitoring, logging, and alerting
- [ ] Schedule backups for `backend/data/scraped_sales.json`
- [ ] Configure rate limiting on `/api/sales/refresh`
- [ ] Set up CDN for frontend assets
- [ ] Test health endpoints and fallback mechanisms

---

## Support & Troubleshooting

**Backend won't start:**
```bash
# Check port conflict
lsof -i :8000

# Verify dependencies
pip list | grep -E "fastapi|uvicorn|httpx"
```

**Frontend build fails:**
```bash
rm -rf node_modules package-lock.json
npm install
npm run build
```

**CORS errors:**
Ensure `CORS_ORIGINS` includes your frontend URL (no trailing slash):
```bash
export CORS_ORIGINS="https://app.example.com"  # ✓
export CORS_ORIGINS="https://app.example.com/" # ✗
```

---

## License

[Specify your license here]

---

## Repository

**GitHub:** https://github.com/rakshitcodesx/ps09-valuation-engine

---

## Status

✅ **Production Ready** — All features implemented, tested, and documented.

Ready to:
- Clone for local development
- Deploy to cloud platforms
- Extend with additional features
- Collaborate with team

---

**Made with ⚙️ by PS-09 Team**

