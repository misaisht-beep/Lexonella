from pydantic_settings import BaseSettings, SettingsConfigDict # type: ignore

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")
    
    minio_endpoint: str
    minio_access_key: str
    minio_secret_key: str
    minio_bucket: str
    minio_secure: bool
    database_url: str
    app_name: str = "Lexonella API"
    debug: bool = False
    

settings = Settings()
