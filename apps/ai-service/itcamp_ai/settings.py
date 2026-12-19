"""Configuration validée au démarrage : le service refuse de démarrer si elle est incomplète."""

from typing import Literal, Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Dimension de la colonne pgvector (`ai_chunks.embedding`). La changer exige une migration.
EMBEDDING_DIMENSIONS = 768


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AI_", extra="ignore", env_ignore_empty=True)

    environment: Literal["development", "test", "production"] = "development"
    internal_token: SecretStr = Field(min_length=32)
    provider: Literal["gemini", "ollama"] = "gemini"

    ollama_url: str = Field(default="http://localhost:11434", pattern=r"^https?://")
    ollama_chat_model: str = "gemma3:4b"
    ollama_embedding_model: str = "embeddinggemma"

    gemini_api_key: SecretStr | None = None
    gemini_chat_model: str = "gemini-3.5-flash-lite"
    gemini_embedding_model: str = "gemini-embedding-2"

    request_timeout_seconds: float = Field(default=100, ge=5, le=600)
    max_concurrency: int = Field(default=4, ge=1, le=64)
    max_output_tokens: int = Field(default=1200, ge=100, le=8192)

    @model_validator(mode="after")
    def check(self) -> Self:
        key = self.gemini_api_key.get_secret_value() if self.gemini_api_key else ""
        if self.provider == "gemini" and not key:
            raise ValueError("AI_GEMINI_API_KEY est requis quand AI_PROVIDER=gemini")
        if self.environment == "production" and "change-me" in self.internal_token.get_secret_value().lower():
            raise ValueError("AI_INTERNAL_TOKEN : valeur fictive interdite en production")
        return self
