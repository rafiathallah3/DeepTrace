from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import auth, mentor, modules, rooms

app = FastAPI(
    title="DeepTrace API",
    version="0.1.0",
    description="Backend relay, starter modules, and Socratic AI proxy for DeepTrace.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(modules.router)
app.include_router(rooms.router)
app.include_router(mentor.router)
app.include_router(auth.router)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "deeptrace-backend"}
