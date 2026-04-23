from uuid import UUID
from datetime import datetime
from fastapi import APIRouter, HTTPException, Body
from pydantic import BaseModel
from app import database

router = APIRouter(prefix="/isolates", tags=["isolates"])


class IsolateCreate(BaseModel):
    sample_id: UUID
    organism_name: str | None = None
    biosafety_level: str
    passage_number: int | None = None
    storage_location: str | None = None
    isolated_at: datetime | None = None
    growth_conditions: str | None = None
    notes: str | None = None
    barcode: str | None = None


class IsolateUpdate(BaseModel):
    sample_id: UUID | None = None
    organism_name: str | None = None
    biosafety_level: str | None = None
    passage_number: int | None = None
    storage_location: str | None = None
    isolated_at: datetime | None = None
    growth_conditions: str | None = None
    notes: str | None = None
    barcode: str | None = None


@router.post("/")
async def create_isolate(isolate: IsolateCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO isolate (sample_id, organism_name, biosafety_level, passage_number, storage_location, isolated_at, growth_conditions, notes, barcode)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            RETURNING *
            """,
            isolate.sample_id,
            isolate.organism_name,
            isolate.biosafety_level,
            isolate.passage_number,
            isolate.storage_location,
            isolate.isolated_at,
            isolate.growth_conditions,
            isolate.notes,
            isolate.barcode,
        )
        return dict(row)


@router.get("/")
async def get_isolates():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        rows = await connection.fetch(
            """
            SELECT i.*, s.sample_type,
                   subj.anon_code AS subject_anon_code,
                   subj.source_type AS subject_source_type
            FROM isolate i
            LEFT JOIN sample s ON i.sample_id = s.id
            LEFT JOIN subject subj ON s.subject_id = subj.id
            ORDER BY i.created_at DESC
            """
        )
        return [dict(row) for row in rows]


@router.get("/{isolate_id}")
async def get_isolate(isolate_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            SELECT i.*, s.sample_type,
                   subj.anon_code AS subject_anon_code,
                   subj.source_type AS subject_source_type
            FROM isolate i
            LEFT JOIN sample s ON i.sample_id = s.id
            LEFT JOIN subject subj ON s.subject_id = subj.id
            WHERE i.id = $1
            """,
            isolate_id,
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Isolate not found")
        return dict(row)


@router.put("/{isolate_id}")
async def update_isolate(isolate_id: UUID, isolate_update: IsolateUpdate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    update_fields, values, idx = [], [], 1
    for field, value in {
        'sample_id': isolate_update.sample_id,
        'organism_name': isolate_update.organism_name,
        'biosafety_level': isolate_update.biosafety_level,
        'passage_number': isolate_update.passage_number,
        'storage_location': isolate_update.storage_location,
        'isolated_at': isolate_update.isolated_at,
        'growth_conditions': isolate_update.growth_conditions,
        'notes': isolate_update.notes,
        'barcode': isolate_update.barcode,
    }.items():
        if value is not None:
            update_fields.append(f"{field} = ${idx}")
            values.append(value)
            idx += 1
    if not update_fields:
        return await get_isolate(isolate_id)
    values.append(isolate_id)
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            f"""
            UPDATE isolate
            SET {', '.join(update_fields)}, updated_at = NOW()
            WHERE id = ${idx}
            RETURNING *
            """,
            *values,
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Isolate not found")
        return dict(row)


@router.patch("/{isolate_id}")
async def patch_isolate(isolate_id: UUID, data: dict = Body(...)):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            UPDATE isolate
            SET barcode = $1, updated_at = NOW()
            WHERE id = $2
            RETURNING *
            """,
            data.get("barcode"),
            isolate_id,
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Isolate not found")
        return dict(row)


@router.delete("/{isolate_id}")
async def delete_isolate(isolate_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow("SELECT id FROM isolate WHERE id = $1", isolate_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Isolate not found")
        run_count = await connection.fetchval("SELECT COUNT(*) FROM sequencing_run WHERE isolate_id = $1", isolate_id)
        if run_count > 0:
            raise HTTPException(status_code=400, detail=f"Cannot delete isolate with {run_count} associated sequencing run(s). Delete runs first.")
        await connection.execute("DELETE FROM isolate WHERE id = $1", isolate_id)
        return {"message": "Isolate deleted successfully"}
