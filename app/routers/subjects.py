from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app import database

router = APIRouter(prefix="/subjects", tags=["subjects"])


class SubjectCreate(BaseModel):
    project_id: UUID
    anon_code: str
    source_type: str
    collection_date: date | None = None
    notes: str | None = None


@router.get("/")
async def get_subjects(project_id: UUID | None = Query(default=None)):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        if project_id is None:
            rows = await connection.fetch(
                '''
                SELECT s.*, p.name AS project_name
                FROM subject s
                LEFT JOIN project p ON p.id = s.project_id
                ORDER BY s.created_at DESC, s.anon_code
                '''
            )
        else:
            rows = await connection.fetch(
                '''
                SELECT s.*, p.name AS project_name
                FROM subject s
                LEFT JOIN project p ON p.id = s.project_id
                WHERE s.project_id = $1
                ORDER BY s.created_at DESC, s.anon_code
                ''',
                project_id,
            )
        return [dict(row) for row in rows]


@router.post("/")
async def create_subject(subject: SubjectCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        exists = await connection.fetchval("SELECT EXISTS(SELECT 1 FROM project WHERE id = $1)", subject.project_id)
        if not exists:
            raise HTTPException(status_code=404, detail="Project not found")

        row = await connection.fetchrow(
            '''
            INSERT INTO subject (project_id, anon_code, source_type, collection_date, notes)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
            ''',
            subject.project_id,
            subject.anon_code,
            subject.source_type,
            subject.collection_date,
            subject.notes,
        )
        return dict(row)
