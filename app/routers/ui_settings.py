from __future__ import annotations

from pathlib import Path
from uuid import uuid4
from typing import Any
from fastapi import APIRouter, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from app import database
from app.storage import put_object, get_object, remove_object

router = APIRouter(prefix="/ui-settings", tags=["ui-settings"])


class UISettingsPayload(BaseModel):
    theme: str | None = None
    accentColor: str | None = None
    wallpaperUrl: str | None = None
    logoUrl: str | None = None
    brandTitle: str | None = None
    brandSubtitle: str | None = None
    dashboardPrefs: dict[str, Any] | None = None


async def _ensure_settings_row(connection):
    row = await connection.fetchrow("SELECT * FROM lab_ui_settings WHERE owner_key = 'default'")
    if row is None:
        row = await connection.fetchrow(
            """
            INSERT INTO lab_ui_settings (owner_key)
            VALUES ('default')
            RETURNING *
            """
        )
    return row


@router.get("/")
async def get_ui_settings():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        row = await _ensure_settings_row(connection)
        return dict(row)


@router.put("/")
async def update_ui_settings(payload: UISettingsPayload):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        await _ensure_settings_row(connection)
        row = await connection.fetchrow(
            """
            UPDATE lab_ui_settings
            SET theme = COALESCE($1, theme),
                accent_color = COALESCE($2, accent_color),
                wallpaper_url = COALESCE($3, wallpaper_url),
                logo_url = COALESCE($4, logo_url),
                brand_title = COALESCE($5, brand_title),
                brand_subtitle = COALESCE($6, brand_subtitle),
                dashboard_prefs = COALESCE($7, dashboard_prefs),
                updated_at = NOW()
            WHERE owner_key = 'default'
            RETURNING *
            """,
            payload.theme,
            payload.accentColor,
            payload.wallpaperUrl,
            payload.logoUrl,
            payload.brandTitle,
            payload.brandSubtitle,
            payload.dashboardPrefs,
        )
        return dict(row)


@router.post("/assets/{kind}")
async def upload_ui_asset(kind: str, file: UploadFile = File(...)):
    if kind not in {"logo", "wallpaper"}:
        raise HTTPException(status_code=400, detail="Invalid asset kind")
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")

    extension = Path(file.filename or "").suffix
    object_name = f"ui-assets/{kind}-{uuid4()}{extension}"
    await put_object(
        object_name=object_name,
        data=content,
        length=len(content),
        content_type=file.content_type or "application/octet-stream",
    )

    async with database.pool.acquire() as connection:
        row = await _ensure_settings_row(connection)
        old_path = row[f"{kind}_path"]
        if old_path:
            try:
                await remove_object(old_path)
            except Exception:
                pass
        updated = await connection.fetchrow(
            f"""
            UPDATE lab_ui_settings
            SET {kind}_path = $1,
                {kind}_url = $2,
                updated_at = NOW()
            WHERE owner_key = 'default'
            RETURNING *
            """,
            object_name,
            f"/ui-settings/assets/{kind}",
        )
        return {"assetUrl": f"/ui-settings/assets/{kind}", "settings": dict(updated)}


@router.get("/assets/{kind}")
async def get_ui_asset(kind: str):
    if kind not in {"logo", "wallpaper"}:
        raise HTTPException(status_code=400, detail="Invalid asset kind")
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        row = await _ensure_settings_row(connection)
        object_path = row[f"{kind}_path"]
        if not object_path:
            raise HTTPException(status_code=404, detail="Asset not configured")
        response = await get_object(object_path)
        content = await response.read()
        return StreamingResponse(iter([content]), media_type="image/*", headers={"Cache-Control": "no-store"})
