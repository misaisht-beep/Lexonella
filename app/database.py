import asyncpg
from app.config import settings

pool = None

async def init_pool():
    global pool
    pool = await asyncpg.create_pool(dsn=settings.database_url)

async def close_pool():
    global pool
    if pool:
        await pool.close()
