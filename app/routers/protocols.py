from __future__ import annotations

from pathlib import Path
from uuid import UUID, uuid4
from typing import Optional
from fastapi import APIRouter, HTTPException, UploadFile, File, Form, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from app import database
from app.storage import put_object, get_object, remove_object

router = APIRouter(prefix="/protocols", tags=["protocols"])


class ProtocolCategoryCreate(BaseModel):
    name: str
    parent_id: UUID | None = None
    description: str | None = None
    sort_order: int = 0


class ProtocolCategoryUpdate(BaseModel):
    name: str | None = None
    parent_id: UUID | None = None
    description: str | None = None
    sort_order: int | None = None


class ProtocolCreate(BaseModel):
    name: str
    category_id: UUID | None = None
    version: str = 'v1.0'
    description: Optional[str] = None


class ProtocolUpdate(BaseModel):
    name: Optional[str] = None
    category_id: UUID | None = None
    version: Optional[str] = None
    description: Optional[str] = None


@router.get('/categories')
async def get_protocol_categories():
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        rows = await connection.fetch(
            """
            SELECT c.*, COALESCE(COUNT(p.id), 0) AS protocol_count
            FROM protocol_category c
            LEFT JOIN protocol p ON p.category_id = c.id
            GROUP BY c.id
            ORDER BY c.sort_order, c.name
            """
        )
        return [dict(row) for row in rows]


@router.post('/categories')
async def create_protocol_category(category: ProtocolCategoryCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO protocol_category (name, parent_id, description, sort_order)
            VALUES ($1, $2, $3, $4)
            RETURNING *
            """,
            category.name,
            category.parent_id,
            category.description,
            category.sort_order,
        )
        return dict(row)


@router.put('/categories/{category_id}')
async def update_protocol_category(category_id: UUID, payload: ProtocolCategoryUpdate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    fields, values, idx = [], [], 1
    for field, value in {
        'name': payload.name,
        'parent_id': payload.parent_id,
        'description': payload.description,
        'sort_order': payload.sort_order,
    }.items():
        if value is not None:
            fields.append(f"{field} = ${idx}")
            values.append(value)
            idx += 1
    if not fields:
        raise HTTPException(status_code=400, detail='No fields to update')
    values.append(category_id)
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            f"""
            UPDATE protocol_category
            SET {', '.join(fields)}, updated_at = NOW()
            WHERE id = ${idx}
            RETURNING *
            """,
            *values,
        )
        if row is None:
            raise HTTPException(status_code=404, detail='Category not found')
        return dict(row)


@router.delete('/categories/{category_id}')
async def delete_protocol_category(category_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        await connection.execute("UPDATE protocol SET category_id = NULL, updated_at = NOW() WHERE category_id = $1", category_id)
        await connection.execute('DELETE FROM protocol_category WHERE id = $1', category_id)
        return {'message': 'Category deleted successfully'}


@router.post('/')
async def create_protocol(protocol: ProtocolCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO protocol (name, category_id, version, description)
            VALUES ($1, $2, $3, $4)
            RETURNING *
            """,
            protocol.name,
            protocol.category_id,
            protocol.version,
            protocol.description,
        )
        return dict(row)


@router.get('/')
async def get_protocols(category_id: UUID | None = Query(default=None), search: str | None = Query(default=None)):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    clauses, values, idx = [], [], 1
    if category_id is not None:
        clauses.append(f'p.category_id = ${idx}')
        values.append(category_id)
        idx += 1
    if search:
        clauses.append(f"(p.name ILIKE ${idx} OR COALESCE(p.description, '') ILIKE ${idx})")
        values.append(f'%{search}%')
        idx += 1
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ''
    async with database.pool.acquire() as connection:
        rows = await connection.fetch(
            f"""
            SELECT p.*, c.name AS category_name,
                   COUNT(d.id) AS document_count,
                   COALESCE(MAX(d.created_at), p.updated_at, p.created_at) AS last_updated
            FROM protocol p
            LEFT JOIN protocol_category c ON c.id = p.category_id
            LEFT JOIN protocol_document d ON d.protocol_id = p.id
            {where_sql}
            GROUP BY p.id, c.name
            ORDER BY COALESCE(c.name, 'Sem categoria'), p.name, p.version
            """,
            *values,
        )
        return [dict(row) for row in rows]


@router.get('/{protocol_id}')
async def get_protocol(protocol_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT p.*, c.name AS category_name,
                   COUNT(d.id) AS document_count,
                   COALESCE(MAX(d.created_at), p.updated_at, p.created_at) AS last_updated
            FROM protocol p
            LEFT JOIN protocol_category c ON c.id = p.category_id
            LEFT JOIN protocol_document d ON d.protocol_id = p.id
            WHERE p.id = $1
            GROUP BY p.id, c.name
            """,
            protocol_id,
        )
        if row is None:
            raise HTTPException(status_code=404, detail='Protocol not found')
        return dict(row)


@router.put('/{protocol_id}')
async def update_protocol(protocol_id: UUID, payload: ProtocolUpdate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    fields, values, idx = [], [], 1
    for field, value in {
        'name': payload.name,
        'category_id': payload.category_id,
        'version': payload.version,
        'description': payload.description,
    }.items():
        if value is not None:
            fields.append(f"{field} = ${idx}")
            values.append(value)
            idx += 1
    if not fields:
        return await get_protocol(protocol_id)
    values.append(protocol_id)
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            f"""
            UPDATE protocol
            SET {', '.join(fields)}, updated_at = NOW()
            WHERE id = ${idx}
            RETURNING *
            """,
            *values,
        )
        if row is None:
            raise HTTPException(status_code=404, detail='Protocol not found')
        return dict(row)


@router.delete('/{protocol_id}')
async def delete_protocol(protocol_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        docs = await connection.fetch('SELECT storage_path FROM protocol_document WHERE protocol_id = $1', protocol_id)
        for doc in docs:
          try:
            await remove_object(doc['storage_path'])
          except Exception:
            pass
        await connection.execute('DELETE FROM protocol_document WHERE protocol_id = $1', protocol_id)
        await connection.execute('DELETE FROM protocol WHERE id = $1', protocol_id)
        return {'message': 'Protocol deleted successfully'}


@router.post('/{protocol_id}/upload')
async def upload_protocol_document(protocol_id: UUID, file: UploadFile = File(...), description: Optional[str] = Form(None)):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail='Empty file')
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail='File too large. Maximum size is 50MB')
    extension = Path(file.filename or '').suffix
    object_name = f"protocols/{protocol_id}/{uuid4()}{extension}"
    await put_object(object_name=object_name, data=content, length=len(content), content_type=file.content_type or 'application/octet-stream')
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO protocol_document (protocol_id, storage_path, filename, original_filename, file_size, mime_type, description)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *
            """,
            protocol_id,
            object_name,
            Path(object_name).name,
            file.filename,
            len(content),
            file.content_type or 'application/octet-stream',
            description,
        )
        await connection.execute('UPDATE protocol SET updated_at = NOW() WHERE id = $1', protocol_id)
        return dict(row)


@router.get('/{protocol_id}/documents')
async def get_protocol_documents(protocol_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        rows = await connection.fetch('SELECT * FROM protocol_document WHERE protocol_id = $1 ORDER BY created_at DESC', protocol_id)
        return [dict(row) for row in rows]


@router.get('/documents/{document_id}/download')
async def download_protocol_document(document_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow('SELECT * FROM protocol_document WHERE id = $1', document_id)
        if row is None:
            raise HTTPException(status_code=404, detail='Document not found')
        response = await get_object(row['storage_path'])
        content = await response.read()
        return StreamingResponse(iter([content]), media_type=row['mime_type'] or 'application/octet-stream', headers={'Content-Disposition': f"attachment; filename={row['original_filename']}"})


@router.delete('/documents/{document_id}')
async def delete_protocol_document(document_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail='Database not ready')
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow('SELECT * FROM protocol_document WHERE id = $1', document_id)
        if row is None:
            raise HTTPException(status_code=404, detail='Document not found')
        try:
            await remove_object(row['storage_path'])
        except Exception:
            pass
        await connection.execute('DELETE FROM protocol_document WHERE id = $1', document_id)
        await connection.execute('UPDATE protocol SET updated_at = NOW() WHERE id = $1', row['protocol_id'])
        return {'message': 'Document deleted successfully'}
