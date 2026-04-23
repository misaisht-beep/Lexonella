from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.storage import init_storage
from app.database import init_pool, close_pool
from app.routers.samples import router as samples_router
from app.routers.files import router as files_router
from app.routers import experiments, subjects, projects
from app.routers.isolates import router as isolates_router
from app.routers.protocols import router as protocols_router
from app.routers.ui_settings import router as ui_settings_router
from app.routers.journal import router as journal_router

BASE_DIR = Path(__file__).resolve().parents[1]
ASSETS_DIR = BASE_DIR / "assets"
INDEX_FILE = BASE_DIR / "index.html"


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_pool()
    await init_storage()
    yield
    await close_pool()


app = FastAPI(lifespan=lifespan, title=settings.app_name)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(samples_router)
app.include_router(files_router)
app.include_router(experiments.router)
app.include_router(subjects.router)
app.include_router(projects.router)
app.include_router(isolates_router)
app.include_router(protocols_router)
app.include_router(ui_settings_router)
app.include_router(journal_router)

if ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")


@app.get("/health")
async def read_health():
    return {settings.app_name: "ONLINE!"}


@app.get("/")
async def serve_index():
    if not INDEX_FILE.exists():
        return {"detail": "index.html not found"}
    return FileResponse(INDEX_FILE)


@app.get("/app")
async def serve_app_alias():
    if not INDEX_FILE.exists():
        return {"detail": "index.html not found"}
    return FileResponse(INDEX_FILE)
