
from __future__ import annotations

import os
import re
from datetime import date, datetime
from pathlib import Path
from typing import Optional
from urllib.parse import quote
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel, field_validator

from app import database
from app.config import settings
from app.storage import get_object, put_object, remove_object

router = APIRouter(prefix="/journal", tags=["journal"])

VALID_STORAGE_MODES = {"database", "hybrid", "obsidian_vault"}


class JournalCreate(BaseModel):
    title: str
    content: str = ""
    entry_date: date | None = None
    author_name: str | None = None
    status: str = "draft"
    tags: list[str] = []
    storage_mode: str = "database"
    project_id: UUID | None = None
    subject_id: UUID | None = None
    sample_id: UUID | None = None
    isolate_id: UUID | None = None
    experiment_id: UUID | None = None
    protocol_id: UUID | None = None

    @field_validator("storage_mode")
    @classmethod
    def validate_storage_mode(cls, value: str) -> str:
        value = (value or "database").strip().lower()
        if value not in VALID_STORAGE_MODES:
            raise ValueError(f"storage_mode must be one of {sorted(VALID_STORAGE_MODES)}")
        return value

    @field_validator("tags")
    @classmethod
    def normalize_tags(cls, tags: list[str]) -> list[str]:
        cleaned: list[str] = []
        for tag in tags or []:
            tag = str(tag).strip().lower().replace(" ", "-")
            if tag and tag not in cleaned:
                cleaned.append(tag)
        return cleaned


class JournalUpdate(BaseModel):
    title: str | None = None
    content: str | None = None
    entry_date: date | None = None
    author_name: str | None = None
    status: str | None = None
    tags: list[str] | None = None
    storage_mode: str | None = None
    project_id: UUID | None = None
    subject_id: UUID | None = None
    sample_id: UUID | None = None
    isolate_id: UUID | None = None
    experiment_id: UUID | None = None
    protocol_id: UUID | None = None

    @field_validator("storage_mode")
    @classmethod
    def validate_storage_mode(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip().lower()
        if value not in VALID_STORAGE_MODES:
            raise ValueError(f"storage_mode must be one of {sorted(VALID_STORAGE_MODES)}")
        return value

    @field_validator("tags")
    @classmethod
    def normalize_tags(cls, tags: list[str] | None) -> list[str] | None:
        if tags is None:
            return None
        cleaned: list[str] = []
        for tag in tags:
            tag = str(tag).strip().lower().replace(" ", "-")
            if tag and tag not in cleaned:
                cleaned.append(tag)
        return cleaned


def require_db():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")


def slugify(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9._ -]", "", (value or "").strip())
    value = re.sub(r"\s+", " ", value).strip()
    return value or "journal-entry"


def obsidian_paths() -> tuple[Path | None, str | None]:
    vault_path = os.getenv("OBSIDIAN_VAULT_PATH")
    vault_name = os.getenv("OBSIDIAN_VAULT_NAME")
    return (Path(vault_path).expanduser() if vault_path else None, vault_name)


def build_obsidian_uri(note_path: str | None) -> str | None:
    if not note_path:
        return None
    vault_root, vault_name = obsidian_paths()
    if not vault_root:
        return None
    final_name = vault_name or vault_root.name
    return f"obsidian://open?vault={quote(final_name)}&file={quote(note_path)}"


def serialize_entry(row: dict) -> dict:
    row = dict(row)
    row["obsidian_uri"] = build_obsidian_uri(row.get("obsidian_note_path"))
    if row.get("tags") is None:
        row["tags"] = []
    return row


async def ensure_vault_ready(storage_mode: str):
    if storage_mode in {"hybrid", "obsidian_vault"}:
        vault_root, _ = obsidian_paths()
        if not vault_root:
            raise HTTPException(
                status_code=400,
                detail="OBSIDIAN_VAULT_PATH is not configured on the server"
            )
        vault_root.mkdir(parents=True, exist_ok=True)


async def fetch_entry(connection, entry_id: UUID):
    row = await connection.fetchrow(
        '''
        SELECT je.*,
               p.name AS project_name,
               pr.name AS protocol_name
        FROM journal_entry je
        LEFT JOIN project p ON p.id = je.project_id
        LEFT JOIN protocol pr ON pr.id = je.protocol_id
        WHERE je.id = $1
        ''',
        entry_id,
    )
    return dict(row) if row else None


async def fetch_attachments(connection, entry_id: UUID):
    rows = await connection.fetch(
        '''
        SELECT id, journal_entry_id, filename, mime_type, file_size_bytes, storage_path, description, created_at
        FROM journal_attachment
        WHERE journal_entry_id = $1
        ORDER BY created_at DESC, filename
        ''',
        entry_id,
    )
    return [dict(row) for row in rows]


def build_markdown(entry: dict, attachments: list[dict], attachment_links: list[str]) -> str:
    tags = entry.get("tags") or []
    frontmatter = [
        "---",
        f"title: {entry.get('title') or 'Untitled'}",
        f"date: {entry.get('entry_date') or date.today().isoformat()}",
        f"status: {entry.get('status') or 'draft'}",
        f"author: {entry.get('author_name') or ''}",
        f"storage_mode: {entry.get('storage_mode') or 'database'}",
        f"project_id: {entry.get('project_id') or ''}",
        f"sample_id: {entry.get('sample_id') or ''}",
        f"experiment_id: {entry.get('experiment_id') or ''}",
        f"protocol_id: {entry.get('protocol_id') or ''}",
        "tags:",
    ]
    if tags:
        frontmatter.extend([f"  - {tag}" for tag in tags])
    else:
        frontmatter.append("  - journal")
    frontmatter.append("---")

    refs = []
    if entry.get("project_name"):
        refs.append(f"- Project: {entry['project_name']}")
    if entry.get("sample_id"):
        refs.append(f"- Sample: {entry['sample_id']}")
    if entry.get("experiment_id"):
        refs.append(f"- Experiment: {entry['experiment_id']}")
    if entry.get("protocol_name"):
        refs.append(f"- Protocol: {entry['protocol_name']}")

    parts = [
        "\n".join(frontmatter),
        "",
        f"# {entry.get('title') or 'Untitled'}",
        "",
    ]
    if refs:
        parts.extend(["## Linked records", *refs, ""])
    parts.extend([
        "## Entry",
        entry.get("content") or "_No content provided._",
        "",
    ])
    if attachments:
        parts.append("## Attachments")
        if attachment_links:
            parts.extend(attachment_links)
        else:
            parts.extend([f"- {item['filename']}" for item in attachments])
        parts.append("")
    return "\n".join(parts).strip() + "\n"


async def export_entry_to_obsidian(connection, entry_id: UUID) -> dict:
    vault_root, _ = obsidian_paths()
    if not vault_root:
        raise HTTPException(status_code=400, detail="OBSIDIAN_VAULT_PATH is not configured")

    entry = await fetch_entry(connection, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Journal entry not found")

    attachments = await fetch_attachments(connection, entry_id)
    entry_date = entry.get("entry_date") or date.today()
    note_name = f"{entry_date.isoformat()} - {slugify(entry.get('title') or 'Journal Entry')}.md"
    note_rel = Path("Journal") / str(entry_date.year) / note_name
    note_abs = vault_root / note_rel
    note_abs.parent.mkdir(parents=True, exist_ok=True)

    attachment_links: list[str] = []
    if attachments:
        attach_root_rel = Path(os.getenv("OBSIDIAN_ATTACHMENTS_DIR", "Attachments")) / str(entry_id)
        attach_root_abs = vault_root / attach_root_rel
        attach_root_abs.mkdir(parents=True, exist_ok=True)
        for item in attachments:
            try:
                obj = await get_object(settings.minio_bucket, item["storage_path"])
                data = obj.read()
                obj.close()
                obj.release_conn()
                filename = slugify(item["filename"])
                target_rel = attach_root_rel / filename
                target_abs = vault_root / target_rel
                target_abs.write_bytes(data)
                if (item.get("mime_type") or "").startswith("image/"):
                    attachment_links.append(f"![[{target_rel.as_posix()}]]")
                else:
                    attachment_links.append(f"- [[{target_rel.as_posix()}]]")
            except Exception:
                attachment_links.append(f"- {item['filename']}")

    markdown = build_markdown(entry, attachments, attachment_links)
    note_abs.write_text(markdown, encoding="utf-8")

    await connection.execute(
        '''
        UPDATE journal_entry
        SET obsidian_note_path = $1,
            updated_at = NOW()
        WHERE id = $2
        ''',
        note_rel.as_posix(),
        entry_id,
    )

    entry["obsidian_note_path"] = note_rel.as_posix()
    entry["obsidian_uri"] = build_obsidian_uri(note_rel.as_posix())
    return entry


@router.get("/")
async def get_journal_entries(
    search: str | None = None,
    project_id: UUID | None = None,
    sample_id: UUID | None = None,
    experiment_id: UUID | None = None,
    protocol_id: UUID | None = None,
):
    require_db()
    search = (search or "").strip().lower()
    async with database.pool.acquire() as connection:
        rows = await connection.fetch(
            '''
            SELECT je.*,
                   p.name AS project_name,
                   pr.name AS protocol_name
            FROM journal_entry je
            LEFT JOIN project p ON p.id = je.project_id
            LEFT JOIN protocol pr ON pr.id = je.protocol_id
            WHERE ($1 = '' OR LOWER(COALESCE(je.title, '')) LIKE '%' || $1 || '%' OR LOWER(COALESCE(je.content, '')) LIKE '%' || $1 || '%' OR EXISTS (
                SELECT 1 FROM unnest(COALESCE(je.tags, ARRAY[]::text[])) AS tag WHERE LOWER(tag) LIKE '%' || $1 || '%'
            ))
              AND ($2::uuid IS NULL OR je.project_id = $2)
              AND ($3::uuid IS NULL OR je.sample_id = $3)
              AND ($4::uuid IS NULL OR je.experiment_id = $4)
              AND ($5::uuid IS NULL OR je.protocol_id = $5)
            ORDER BY je.entry_date DESC NULLS LAST, je.created_at DESC
            ''',
            search,
            project_id,
            sample_id,
            experiment_id,
            protocol_id,
        )
        return [serialize_entry(row) for row in rows]


@router.get("/{entry_id}")
async def get_journal_entry(entry_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        row = await fetch_entry(connection, entry_id)
        if not row:
            raise HTTPException(status_code=404, detail="Journal entry not found")
        return serialize_entry(row)


@router.post("/")
async def create_journal_entry(entry: JournalCreate):
    require_db()
    await ensure_vault_ready(entry.storage_mode)
    async with database.pool.acquire() as connection:
        entry_id = uuid4()
        row = await connection.fetchrow(
            '''
            INSERT INTO journal_entry (
                id, title, content, entry_date, author_name, status, tags, storage_mode,
                project_id, subject_id, sample_id, isolate_id, experiment_id, protocol_id
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9, $10, $11, $12, $13, $14)
            RETURNING *
            ''',
            entry_id,
            entry.title,
            entry.content,
            entry.entry_date or date.today(),
            entry.author_name,
            entry.status,
            entry.tags,
            entry.storage_mode,
            entry.project_id,
            entry.subject_id,
            entry.sample_id,
            entry.isolate_id,
            entry.experiment_id,
            entry.protocol_id,
        )
        if entry.storage_mode in {"hybrid", "obsidian_vault"}:
            await export_entry_to_obsidian(connection, entry_id)
        final_row = await fetch_entry(connection, entry_id)
        return serialize_entry(final_row)


@router.put("/{entry_id}")
async def update_journal_entry(entry_id: UUID, entry: JournalUpdate):
    require_db()
    async with database.pool.acquire() as connection:
        existing = await fetch_entry(connection, entry_id)
        if not existing:
            raise HTTPException(status_code=404, detail="Journal entry not found")

        updates = {
            "title": entry.title,
            "content": entry.content,
            "entry_date": entry.entry_date,
            "author_name": entry.author_name,
            "status": entry.status,
            "tags": entry.tags,
            "storage_mode": entry.storage_mode,
            "project_id": entry.project_id,
            "subject_id": entry.subject_id,
            "sample_id": entry.sample_id,
            "isolate_id": entry.isolate_id,
            "experiment_id": entry.experiment_id,
            "protocol_id": entry.protocol_id,
        }
        merged = dict(existing)
        for key, value in updates.items():
            if value is not None:
                merged[key] = value

        await ensure_vault_ready(merged.get("storage_mode") or "database")

        row = await connection.fetchrow(
            '''
            UPDATE journal_entry
            SET title = $2,
                content = $3,
                entry_date = $4,
                author_name = $5,
                status = $6,
                tags = $7::text[],
                storage_mode = $8,
                project_id = $9,
                subject_id = $10,
                sample_id = $11,
                isolate_id = $12,
                experiment_id = $13,
                protocol_id = $14,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
            ''',
            entry_id,
            merged.get("title"),
            merged.get("content"),
            merged.get("entry_date") or date.today(),
            merged.get("author_name"),
            merged.get("status") or "draft",
            merged.get("tags") or [],
            merged.get("storage_mode") or "database",
            merged.get("project_id"),
            merged.get("subject_id"),
            merged.get("sample_id"),
            merged.get("isolate_id"),
            merged.get("experiment_id"),
            merged.get("protocol_id"),
        )
        if (merged.get("storage_mode") or "database") in {"hybrid", "obsidian_vault"}:
            await export_entry_to_obsidian(connection, entry_id)
        final_row = await fetch_entry(connection, entry_id)
        return serialize_entry(final_row)


@router.delete("/{entry_id}")
async def delete_journal_entry(entry_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow("SELECT id, obsidian_note_path FROM journal_entry WHERE id = $1", entry_id)
        if not row:
            raise HTTPException(status_code=404, detail="Journal entry not found")

        attachments = await fetch_attachments(connection, entry_id)
        for item in attachments:
            try:
                await remove_object(settings.minio_bucket, item["storage_path"])
            except Exception:
                pass

        if row["obsidian_note_path"]:
            vault_root, _ = obsidian_paths()
            if vault_root:
                note_abs = vault_root / row["obsidian_note_path"]
                if note_abs.exists():
                    note_abs.unlink()

        await connection.execute("DELETE FROM journal_entry WHERE id = $1", entry_id)
        return {"message": "Journal entry deleted successfully"}


@router.get("/{entry_id}/attachments")
async def get_journal_attachments(entry_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        exists = await connection.fetchval("SELECT EXISTS(SELECT 1 FROM journal_entry WHERE id = $1)", entry_id)
        if not exists:
            raise HTTPException(status_code=404, detail="Journal entry not found")
        return await fetch_attachments(connection, entry_id)


@router.post("/{entry_id}/attachments")
async def upload_journal_attachment(
    entry_id: UUID,
    file: UploadFile = File(...),
    description: str | None = Form(default=None),
):
    require_db()
    async with database.pool.acquire() as connection:
        exists = await connection.fetchval("SELECT EXISTS(SELECT 1 FROM journal_entry WHERE id = $1)", entry_id)
        if not exists:
            raise HTTPException(status_code=404, detail="Journal entry not found")

        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")

        attachment_id = uuid4()
        object_name = f"journal/{entry_id}/{attachment_id}_{slugify(file.filename)}"
        await put_object(
            settings.minio_bucket,
            object_name,
            content,
            len(content),
            file.content_type or "application/octet-stream",
        )
        row = await connection.fetchrow(
            '''
            INSERT INTO journal_attachment (
                id, journal_entry_id, filename, mime_type, file_size_bytes, storage_path, description
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *
            ''',
            attachment_id,
            entry_id,
            file.filename,
            file.content_type,
            len(content),
            object_name,
            description,
        )
        storage_mode = await connection.fetchval("SELECT storage_mode FROM journal_entry WHERE id = $1", entry_id)
        if storage_mode in {"hybrid", "obsidian_vault"}:
            await export_entry_to_obsidian(connection, entry_id)
        return dict(row)


@router.delete("/attachments/{attachment_id}")
async def delete_journal_attachment(attachment_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            "SELECT id, journal_entry_id, storage_path FROM journal_attachment WHERE id = $1",
            attachment_id,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Attachment not found")

        try:
            await remove_object(settings.minio_bucket, row["storage_path"])
        except Exception:
            pass

        await connection.execute("DELETE FROM journal_attachment WHERE id = $1", attachment_id)
        storage_mode = await connection.fetchval("SELECT storage_mode FROM journal_entry WHERE id = $1", row["journal_entry_id"])
        if storage_mode in {"hybrid", "obsidian_vault"}:
            await export_entry_to_obsidian(connection, row["journal_entry_id"])
        return {"message": "Attachment deleted successfully"}


@router.get("/attachments/{attachment_id}/download")
async def download_journal_attachment(attachment_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            "SELECT filename, mime_type, storage_path FROM journal_attachment WHERE id = $1",
            attachment_id,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Attachment not found")

    obj = await get_object(settings.minio_bucket, row["storage_path"])
    data = obj.read()
    obj.close()
    obj.release_conn()
    headers = {"Content-Disposition": f'attachment; filename="{row["filename"]}"'}
    return StreamingResponse(iter([data]), media_type=row["mime_type"] or "application/octet-stream", headers=headers)


@router.get("/{entry_id}/markdown")
async def get_journal_markdown(entry_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        entry = await fetch_entry(connection, entry_id)
        if not entry:
            raise HTTPException(status_code=404, detail="Journal entry not found")
        attachments = await fetch_attachments(connection, entry_id)
        markdown = build_markdown(entry, attachments, [])
        return PlainTextResponse(markdown, media_type="text/markdown")


@router.post("/{entry_id}/export-obsidian")
async def export_journal_to_obsidian(entry_id: UUID):
    require_db()
    async with database.pool.acquire() as connection:
        entry = await export_entry_to_obsidian(connection, entry_id)
        return {
            "message": "Journal entry exported to Obsidian",
            "obsidian_note_path": entry.get("obsidian_note_path"),
            "obsidian_uri": entry.get("obsidian_uri"),
        }
