from uuid import UUID
from datetime import datetime
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app import database

router = APIRouter(prefix="/samples", tags=["samples"])

class SampleCreate(BaseModel):
    subject_id: UUID
    barcode: str | None = None
    sample_type: str
    storage_location: str | None = None
    collector: str
    collected_at: datetime

class SampleUpdate(BaseModel):
    subject_id: UUID | None = None
    barcode: str | None = None
    sample_type: str | None = None
    storage_location: str | None = None
    collector: str | None = None
    collected_at: datetime | None = None

@router.post("/")
async def create_sample(sample: SampleCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO sample (subject_id, barcode, sample_type, storage_location, collector, collected_at)
            VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
            """,
            sample.subject_id,
            sample.barcode,
            sample.sample_type,
            sample.storage_location,
            sample.collector,
            sample.collected_at
        )
        return dict(row)

@router.get("/")
async def get_samples():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    
    async with database.pool.acquire() as connection:
        rows = await connection.fetch("""
            SELECT s.*, subj.anon_code AS subject_anon_code, subj.source_type AS subject_source_type
            FROM sample s
            LEFT JOIN subject subj ON s.subject_id = subj.id
            ORDER BY s.created_at DESC
        """)
        return [dict(row) for row in rows]

@router.get("/{sample_id}")
async def get_sample(sample_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        row = await connection.fetchrow("""
            SELECT s.*, subj.anon_code AS subject_anon_code, subj.source_type AS subject_source_type
            FROM sample s
            LEFT JOIN subject subj ON s.subject_id = subj.id
            WHERE s.id = $1
        """, sample_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Sample not found")
        return dict(row)

@router.put("/{sample_id}")
async def update_sample(sample_id: UUID, sample_update: SampleUpdate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    # Build dynamic update query based on provided fields
    update_fields = []
    values = []
    param_index = 1
    
    if sample_update.subject_id is not None:
        update_fields.append(f"subject_id = ${param_index}")
        values.append(sample_update.subject_id)
        param_index += 1
    
    if sample_update.barcode is not None:
        update_fields.append(f"barcode = ${param_index}")
        values.append(sample_update.barcode)
        param_index += 1
    
    if sample_update.sample_type is not None:
        update_fields.append(f"sample_type = ${param_index}")
        values.append(sample_update.sample_type)
        param_index += 1
    
    if sample_update.storage_location is not None:
        update_fields.append(f"storage_location = ${param_index}")
        values.append(sample_update.storage_location)
        param_index += 1
    
    if sample_update.collector is not None:
        update_fields.append(f"collector = ${param_index}")
        values.append(sample_update.collector)
        param_index += 1
    
    if sample_update.collected_at is not None:
        update_fields.append(f"collected_at = ${param_index}")
        values.append(sample_update.collected_at)
        param_index += 1
    
    # If no fields to update, return existing record
    if not update_fields:
        return await get_sample(sample_id)
    
    # Add updated_at timestamp
    update_fields.append(f"updated_at = NOW()")
    
    values.append(sample_id)
    
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            f"""
            UPDATE sample
            SET {', '.join(update_fields)}
            WHERE id = ${param_index}
            RETURNING *
            """,
            *values
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Sample not found")
        return dict(row)

@router.delete("/{sample_id}")
async def delete_sample(sample_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        # Check if sample exists
        row = await connection.fetchrow("SELECT id FROM sample WHERE id = $1", sample_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Sample not found")
        
        # Check if there are any isolates referencing this sample
        isolate_count = await connection.fetchval(
            "SELECT COUNT(*) FROM isolate WHERE sample_id = $1",
            sample_id
        )
        if isolate_count > 0:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot delete sample with {isolate_count} associated isolate(s). Delete isolates first."
            )
        
        # Delete the sample
        await connection.execute("DELETE FROM sample WHERE id = $1", sample_id)
        
        return {"message": "Sample deleted successfully"}



