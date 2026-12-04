# VALUATION // ENGINE — Quick Start Deployment Guide

**Project:** VALUATION // ENGINE (PS-09)  
**Status:** ✅ Production Ready  
**Last Updated:** December 2024

---

## Quick Deploy (Docker Compose)

```bash
# Clone/navigate to project
cd ps09-valuation-engine

# Start full stack (API + Web)
docker-compose up -d

# Check status
docker-compose ps
docker logs valuation-engine-api
docker logs valuation-engine-web

# Access
# API:  http://localhost:8000
# Web:  http://localhost
# Docs: http://localhost:8000/docs
```

**Stop:**
```bash
docker-compose down
```

---

## Quick Deploy (Local Development)

### Backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
PORT=8000 CORS_ORIGINS="http://localhost:5173" python3 -m uvicorn main:app --reload
# API: http://localhost:8000
```

### Frontend (new terminal)
```bash
cd frontend
npm install
npm run dev
# Web: http://localhost:5173
```

---

## Environment Configuration

### Backend (`backend/main.py`)

**Variables:**
- `PORT` — API port (default: `8000`)
- `CORS_ORIGINS` — Comma-separated CORS origins (default: `*`)

**Example:**
```bash
export PORT=8000
export CORS_ORIGINS="https://app.example.com,https://staging.example.com"
```

### Frontend (`frontend/.env`)

**Variables:**
- `VITE_BACKEND_URL` — Backend API URL (default: `http://localhost:8000`)

**Example for production:**
```
VITE_BACKEND_URL=https://api.valuation-engine.example.com
```

---

## Cloud Deployment Examples

### Heroku (Backend Only)

```bash
# 1. Create app
heroku create valuation-engine-api

# 2. Set env vars
heroku config:set PORT=8000
heroku config:set CORS_ORIGINS="https://app.example.com"

# 3. Deploy
git push heroku main
```

### Vercel/Netlify (Frontend Only)

1. Connect GitHub repo
2. Set build command: `npm run build`
3. Set output directory: `dist`
4. Add env var: `VITE_BACKEND_URL=https://api.example.com`
5. Deploy

### AWS ECS (Full Stack)

```bash
# Build and push images
docker build -t valuation-api:latest ./backend
docker tag valuation-api:latest YOUR_ECR_REPO/valuation-api:latest
docker push YOUR_ECR_REPO/valuation-api:latest

docker build -t valuation-web:latest ./frontend
docker tag valuation-web:latest YOUR_ECR_REPO/valuation-web:latest
docker push YOUR_ECR_REPO/valuation-web:latest

# Use ECS task definitions or docker-compose with ECS context
docker compose --context myecscontext up -d
```

---

## Health Checks

### Backend Health
```bash
curl http://localhost:8000/health
# Response: {"status": "ok", "mode": "live"}
```

### API Test
```bash
curl -X POST http://localhost:8000/api/estimate \
  -H 'Content-Type: application/json' \
  -d '{
    "sales": [
      {"id": "S1", "label": "iPhone 15", "age_months": 8, "storage_gb": 256, "sale_price": 60000, "condition_factor": 0.9, "battery_pct": 90}
    ],
    "listing": {"label": "iPhone 15 Test", "age_months": 10, "storage_gb": 256}
  }'
```

### Frontend Access
```bash
# Local: http://localhost:5173
# Docker: http://localhost
# Production: https://app.example.com
```

---

## Troubleshooting

### Backend won't start
```bash
# Check port conflict
lsof -i :8000

# Check Python version
python3 --version  # Should be 3.11+

# Check dependencies
pip list | grep -E "fastapi|uvicorn|httpx"

# Check data directory
mkdir -p backend/data
```

### Frontend build fails
```bash
# Clear cache
rm -rf node_modules package-lock.json
npm install

# Rebuild
npm run build

# Check VITE_BACKEND_URL
grep VITE_BACKEND .env
```

### CORS errors
```bash
# Check CORS_ORIGINS includes frontend origin
# No trailing slash!
export CORS_ORIGINS="https://app.example.com"  # ✓
export CORS_ORIGINS="https://app.example.com/" # ✗

# Test
curl -H "Origin: https://app.example.com" http://localhost:8000/health
```

### Scraping returns no results
- Amazon India may rate-limit or change page structure
- Fallback to default comps is automatic
- Check `backend/data/scraped_sales.json` for cache

---

## Features Included

✅ **Live Amazon India Scraping** — Real phone listings with condition/battery/age  
✅ **Dual-Method Valuation** — Ridge Linear + Log-Depreciation ensemble  
✅ **80% Confidence Band** — `price_low` and `price_high`  
✅ **Factor Attribution** — Rupee deltas for age, storage, condition, battery  
✅ **Deal Checker** — GREAT DEAL / FAIR MARKET / OVERPRICED verdicts  
✅ **Sell/Hold Signal** — SELL NOW / SELL SOON / HOLD recommendations  
✅ **HTML Report Export** — Self-contained valuation certificate  

---

## Production Checklist

- [ ] Backend: Set `CORS_ORIGINS` to production frontend domain
- [ ] Backend: Set `PORT` if not 8000
- [ ] Frontend: Set `VITE_BACKEND_URL` to production API
- [ ] Frontend: Build with `npm run build`
- [ ] Verify health check: `curl http://api:8000/health`
- [ ] Test valuation: `POST /api/estimate` with sample data
- [ ] Test scraping: `POST /api/sales/refresh`
- [ ] Enable HTTPS for both backend and frontend
- [ ] Set up monitoring/logging
- [ ] Backup `backend/data/` directory regularly

---

## Documentation

- **Full Guide:** `DEPLOYMENT.md`
- **Verification Checklist:** `DEPLOYMENT_CHECKLIST.md`
- **API Docs:** `http://localhost:8000/docs` (Swagger)
- **API OpenAPI:** `http://localhost:8000/openapi.json`

---

## Support

**Backend Issues:**
```bash
docker logs valuation-engine-api
# or
tail -f backend/*.log
```

**Frontend Issues:**
```bash
# Check browser console (F12)
# Check Network tab for API failures
# Verify VITE_BACKEND_URL in production
```

**General:**
1. Check health endpoints
2. Review error logs
3. Verify environment variables
4. Test with curl/Postman before diagnosing frontend

---

## Next Steps

1. **Local Dev:** Follow "Quick Deploy (Local Development)" above
2. **Testing:** Use health checks and API test examples
3. **Production:** Configure environment vars and deploy to cloud platform
4. **Monitoring:** Set up logs and alerts
5. **Backup:** Schedule data directory backups

---

**Ready to deploy!** 🚀

