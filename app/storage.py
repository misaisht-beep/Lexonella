from io import BytesIO
import asyncio
from minio import Minio
from app.config import settings

client = Minio(
    settings.minio_endpoint,
    access_key=settings.minio_access_key,
    secret_key=settings.minio_secret_key,
    secure=settings.minio_secure,
)


def _bucket() -> str:
    return settings.minio_bucket


async def ensure_bucket_exists(bucket_name: str | None = None):
    bucket = bucket_name or _bucket()
    loop = asyncio.get_event_loop()

    def ensure():
        if not client.bucket_exists(bucket):
            client.make_bucket(bucket)

    await loop.run_in_executor(None, ensure)
    return bucket


async def init_storage():
    await ensure_bucket_exists()


async def upload_file(run_id: str, file_name: str, data: bytes, size: int):
    object_name = f"runs/{run_id}/{file_name}"
    await put_object(object_name=object_name, data=data, length=size)
    return object_name


async def put_object(object_name: str, data: bytes, length: int, content_type: str = "application/octet-stream", bucket_name: str | None = None):
    bucket = await ensure_bucket_exists(bucket_name)
    loop = asyncio.get_event_loop()

    def upload():
        client.put_object(bucket, object_name, BytesIO(data), length, content_type=content_type)

    await loop.run_in_executor(None, upload)
    return object_name


async def get_object(object_name: str, bucket_name: str | None = None):
    bucket = await ensure_bucket_exists(bucket_name)
    loop = asyncio.get_event_loop()

    def get():
        return client.get_object(bucket, object_name)

    return await loop.run_in_executor(None, get)


async def remove_object(object_name: str, bucket_name: str | None = None):
    bucket = await ensure_bucket_exists(bucket_name)
    loop = asyncio.get_event_loop()

    def remove():
        client.remove_object(bucket, object_name)

    await loop.run_in_executor(None, remove)
