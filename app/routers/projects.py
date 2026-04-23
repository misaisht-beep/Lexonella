from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import database

router = APIRouter(prefix="/projects", tags=["projects"])


class ProjectCreate(BaseModel):
    name: str
    pi_name: str
    description: str | None = None
    status: str = "active"


@router.get("/")
async def get_projects():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        rows = await connection.fetch(
            "SELECT id, name, description, pi_name, status, created_at, updated_at FROM project ORDER BY created_at DESC, name"
        )
        return [dict(row) for row in rows]


@router.post("/")
async def create_project(project: ProjectCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            '''
            INSERT INTO project (name, description, pi_name, status)
            VALUES ($1, $2, $3, $4)
            RETURNING id, name, description, pi_name, status, created_at, updated_at
            ''',
            project.name,
            project.description,
            project.pi_name,
            project.status,
        )
        return dict(row)
