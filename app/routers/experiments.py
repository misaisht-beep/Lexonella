from fastapi import APIRouter, HTTPException
from app import database
from pydantic import BaseModel, field_validator
from uuid import UUID
from datetime import datetime

router = APIRouter(prefix="/experiments", tags=["experiments"])

class ExperimentCreate(BaseModel):
    platform_id: UUID
    isolate_id: UUID | None = None
    sample_id: UUID | None = None
    run_type: str
    library_prep: str | None = None
    operator: str | None = None
    run_at: datetime | None = None

class ExperimentUpdate(BaseModel):
    platform_id: UUID | None = None
    isolate_id: UUID | None = None
    sample_id: UUID | None = None
    run_type: str | None = None
    library_prep: str | None = None
    operator: str | None = None
    run_at: datetime | None = None
    status: str | None = None

class PlatformCreate(BaseModel):
    name: str
    technology: str
    read_type: str
    description: str | None = None

    @field_validator('technology')
    @classmethod
    def tech_filter(cls, v):
        return v.lower().strip()

    @field_validator('name')
    @classmethod
    def name_filter(cls, v):
        return v.strip()

@router.get("/")
async def get_experiments():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        rows = await connection.fetch("""
            SELECT sr.*, p.name AS platform_name
            FROM sequencing_run sr
            LEFT JOIN platform p ON sr.platform_id = p.id
            ORDER BY sr.created_at DESC
        """)
        return [dict(row) for row in rows]

@router.get("/{experiment_id}")
async def get_experiment(experiment_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        row = await connection.fetchrow("""
            SELECT sr.*, p.name AS platform_name
            FROM sequencing_run sr
            LEFT JOIN platform p ON sr.platform_id = p.id
            WHERE sr.id = $1
        """, experiment_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Experiment not found")
        return dict(row)

@router.post("/")
async def create_experiment(experiment: ExperimentCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    
    # Validate WGS constraint: WGS runs require isolate_id, others require sample_id
    if experiment.run_type == 'wgs':
        if not experiment.isolate_id:
            raise HTTPException(
                status_code=400, 
                detail="WGS runs require an isolate_id"
            )
        if experiment.sample_id is not None:
            raise HTTPException(
                status_code=400,
                detail="WGS runs must have sample_id set to null"
            )
    else:
        if not experiment.sample_id:
            raise HTTPException(
                status_code=400,
                detail=f"{experiment.run_type} runs require a sample_id"
            )
        if experiment.isolate_id is not None:
            raise HTTPException(
                status_code=400,
                detail=f"{experiment.run_type} runs must have isolate_id set to null"
            )

    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO sequencing_run (platform_id, isolate_id, sample_id, run_type, 
                                        library_prep, operator, status, run_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *
            """,
            experiment.platform_id,
            experiment.isolate_id,
            experiment.sample_id,
            experiment.run_type,
            experiment.library_prep,
            experiment.operator,
            'registered',
            experiment.run_at
        )
        return dict(row)

@router.put("/{experiment_id}")
async def update_experiment(experiment_id: UUID, experiment_update: ExperimentUpdate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    # Build dynamic update query based on provided fields
    update_fields = []
    values = []
    param_index = 1
    
    if experiment_update.platform_id is not None:
        update_fields.append(f"platform_id = ${param_index}")
        values.append(experiment_update.platform_id)
        param_index += 1
    
    if experiment_update.isolate_id is not None:
        update_fields.append(f"isolate_id = ${param_index}")
        values.append(experiment_update.isolate_id)
        param_index += 1
    
    if experiment_update.sample_id is not None:
        update_fields.append(f"sample_id = ${param_index}")
        values.append(experiment_update.sample_id)
        param_index += 1
    
    if experiment_update.run_type is not None:
        update_fields.append(f"run_type = ${param_index}")
        values.append(experiment_update.run_type)
        param_index += 1
    
    if experiment_update.library_prep is not None:
        update_fields.append(f"library_prep = ${param_index}")
        values.append(experiment_update.library_prep)
        param_index += 1
    
    if experiment_update.operator is not None:
        update_fields.append(f"operator = ${param_index}")
        values.append(experiment_update.operator)
        param_index += 1
    
    if experiment_update.run_at is not None:
        update_fields.append(f"run_at = ${param_index}")
        values.append(experiment_update.run_at)
        param_index += 1
    
    if experiment_update.status is not None:
        update_fields.append(f"status = ${param_index}")
        values.append(experiment_update.status)
        param_index += 1
    
    # If no fields to update, return existing record
    if not update_fields:
        return await get_experiment(experiment_id)
    
    # Add updated_at timestamp
    update_fields.append(f"updated_at = NOW()")
    
    values.append(experiment_id)
    
    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            f"""
            UPDATE sequencing_run
            SET {', '.join(update_fields)}
            WHERE id = ${param_index}
            RETURNING *
            """,
            *values
        )
        if row is None:
            raise HTTPException(status_code=404, detail="Experiment not found")
        return dict(row)

@router.delete("/{experiment_id}")
async def delete_experiment(experiment_id: UUID):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        # Check if experiment exists
        row = await connection.fetchrow("SELECT id FROM sequencing_run WHERE id = $1", experiment_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Experiment not found")
        
        # Delete the experiment
        await connection.execute("DELETE FROM sequencing_run WHERE id = $1", experiment_id)
        
        return {"message": "Experiment deleted successfully"}

@router.get("/platforms")
async def get_platforms():
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        rows = await connection.fetch("SELECT * FROM platform")
        return [dict(row) for row in rows]

@router.post("/platforms")
async def create_platform(platform: PlatformCreate):
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")

    async with database.pool.acquire() as connection:
        row = await connection.fetchrow(
            """
            INSERT INTO platform (name, technology, read_type, description)
            VALUES ($1, $2, $3, $4) RETURNING *
            """,
            platform.name,
            platform.technology,
            platform.read_type,
            platform.description
        )
        return dict(row)
