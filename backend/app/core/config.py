from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DEV_SECRET = "finpilot-dev-secret-change-in-production-9f8e7d6c5b4a"


class Settings(BaseSettings):
    APP_NAME: str = "FinPilot AI"
    APP_ENV: str = "development"
    APP_SECRET_KEY: str = DEFAULT_DEV_SECRET
    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DATABASE_URL: str = "sqlite:///./finpilot_local.db"
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    # Supabase Configuration (optional in local dev mode)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_STORAGE_BUCKET: str = ""

    # OpenAI Configuration
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        if self.APP_ENV.strip().lower() == "production":
            secret = (self.APP_SECRET_KEY or "").strip()
            if (
                not secret
                or secret == DEFAULT_DEV_SECRET
                or secret.startswith("change-this")
                or len(secret) < 32
            ):
                raise ValueError(
                    "APP_SECRET_KEY must be explicitly configured with at least 32 characters when APP_ENV=production."
                )
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and self.SUPABASE_ANON_KEY.strip())

    @property
    def is_supabase_storage_configured(self) -> bool:
        return bool(
            self.SUPABASE_URL.strip()
            and self.SUPABASE_SERVICE_ROLE_KEY.strip()
            and self.SUPABASE_STORAGE_BUCKET.strip()
        )

    @property
    def is_openai_configured(self) -> bool:
        key = self.OPENAI_API_KEY.strip()
        return bool(key and not key.startswith("your-") and len(key) > 10)

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.strip().lower().startswith("postgres")

    @property
    def upload_path(self) -> Path:
        p = Path(self.UPLOAD_DIR)
        p.mkdir(parents=True, exist_ok=True)
        return p


@lru_cache()
def get_settings() -> Settings:
    return Settings()
