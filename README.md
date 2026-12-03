# [PROJECT_NAME]

> **[ONE_LINE_PITCH — What it does and why it matters]**

## Architecture

```mermaid
flowchart LR
    UI["React + Vite Frontend<br/>(Dark Blueprint UI)"] -->|Demo Mode| MOCK["In-Browser Simulation"]
    UI -->|Live Mode /api/*| API["FastAPI Backend"]
    API --> LLM["LLM / Core Engine"]
    API --> DB["Data Store"]
```

## Key Features
- **Dual-Mode Execution (`Demo` / `Live`):** Runs an interactive in-browser simulation by default with one-click switching to the live FastAPI backend and automatic offline fallback.
- **Architectural Telemetry & Split Workspace:** Real-time metric bus, queue filtering, and step-by-step execution graph with raw JSON inspection.
- **[FEATURE_3]:** [Brief description]

## Quickstart

### 1. Backend (FastAPI)
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

### 2. Frontend (React + Vite)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Deployment
- **Backend (Render / Railway):** Root directory `backend`, build `pip install -r requirements.txt`, start `uvicorn main:app --host 0.0.0.0 --port $PORT`.
- **Frontend (Vercel):** Root directory `frontend`, framework `Vite`, set `VITE_BACKEND_URL` to your deployed backend URL.
