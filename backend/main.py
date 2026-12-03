import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Hackathon Blueprint API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {"status": "ok", "mode": "live"}

@app.get("/api/items")
def get_items():
    return {
        "items": [
            {"id": "RUN-001", "name": "System Bootstrap", "status": "completed", "progress": 100},
            {"id": "RUN-002", "name": "Live API Pipeline", "status": "running", "progress": 64},
        ]
    }

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
