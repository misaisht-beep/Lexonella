from fastapi import APIRouter, HTTPException, UploadFile
import hashlib
from app.storage import upload_file as storage_upload
from app import database

router = APIRouter(prefix="/files", tags=["files"])

def check_sha256(file_content: bytes):
    return hashlib.sha256(file_content).hexdigest()


@router.post("/")

async def upload_file(run_id: str, file: UploadFile, file_type: str, read_pair: str | None = None):
    contents = await file.read()
    file_size = len(contents)
    storage_path = await storage_upload(run_id, file.filename, contents, file_size)
    file_hash = check_sha256(contents)
    
    if database.pool is None:
        raise HTTPException(status_code=503, detail="Database not ready")
    
    async with database.pool.acquire() as connection:
        await connection.execute(
            """
            INSERT INTO data_file (run_id, status, storage_path, sha256_hash, read_pair, file_type, file_size_bytes)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            """,
            run_id,
            "uploaded",
            storage_path,
            file_hash,
            read_pair,
            file_type,
            file_size
        )
    return {"filename": file.filename, "sha256": file_hash}
