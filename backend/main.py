import base64
import hashlib
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from . import gemini
from .files import FileError, render

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
MAX_UPLOAD = max(1, int(os.getenv("MAX_UPLOAD_SIZE_MB", "20"))) * 1024 * 1024
API = FastAPI(title="Plan2Depth")
origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
API.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in origins.split(",") if o.strip()],
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


@API.middleware("http")
async def limit_declared_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if request.url.path in {"/api/preview", "/api/extract"} and content_length:
        if not content_length.isdecimal() or int(content_length) > MAX_UPLOAD + 65536:
            return JSONResponse({"detail": "The upload exceeds the configured file size limit."}, status_code=413)
    return await call_next(request)


@API.get("/api/health")
async def health():
    return {"status": "ok", "geminiConfigured": gemini.configured(), "maxUploadBytes": MAX_UPLOAD}


async def read_page(file: UploadFile, page: int):
    try:
        raw = await file.read(MAX_UPLOAD + 1)
    finally:
        await file.close()
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "The upload exceeds the configured file size limit.")
    if not raw:
        raise HTTPException(422, "The selected file is empty.")
    try:
        return await run_in_threadpool(render, raw, file.filename or "", page)
    except FileError as exc:
        raise HTTPException(422, str(exc)) from exc


@API.post("/api/preview")
async def preview(file: UploadFile = File(), page: int = Form(1)):
    png, width, height, pages = await read_page(file, page)
    try:
        saved = gemini.cached_analysis(page_digest(png), gemini.selected_model()) is not None
    except gemini.ProviderError:
        saved = False
    return {"image": "data:image/png;base64," + base64.b64encode(png).decode(),
            "width": width, "height": height, "pages": pages, "savedAnalysis": saved}


def page_digest(png: bytes) -> str:
    return hashlib.sha256(png + b"architwin-plan-v1").hexdigest()


@API.post("/api/extract")
async def extract(file: UploadFile = File(), page: int = Form(1)):
    png, width, height, _ = await read_page(file, page)
    try:
        result, reused = await gemini.extract(page_digest(png), png)
    except gemini.ProviderError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    if not result.supported:
        raise HTTPException(422, result.reason or "This page does not show a supported single-floor residential plan.")
    return {"plan": result.plan, "aspect": width / height, "reused": reused}
