"""Gemini API (REST) : la clé voyage dans un en-tête, jamais dans l'URL ni dans les journaux."""

from typing import Any

import httpx

from ..settings import EMBEDDING_DIMENSIONS, Settings
from .base import Completion, Embeddings, ProviderError, Turn
from .http import post_json

BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
# Le raisonnement interne de Gemini est décompté de `maxOutputTokens` : marge ajoutée à la réponse.
THINKING_MARGIN_TOKENS = 2048
# Gemini répond en général en quelques secondes, mais laisse parfois une requête sans réponse ou renvoie 503.
ATTEMPTS = 3


class GeminiProvider:
    name = "gemini"
    external = True

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        if settings.gemini_api_key is None:
            raise ValueError("clé Gemini absente")
        self._client = client
        self._attempt_timeout = settings.request_timeout_seconds / ATTEMPTS
        self._headers = {"x-goog-api-key": settings.gemini_api_key.get_secret_value()}
        self.chat_model = settings.gemini_chat_model
        self.embedding_model = settings.gemini_embedding_model

    async def embed(self, texts: list[str]) -> Embeddings:
        model = f"models/{self.embedding_model}"
        data = await post_json(
            self._client,
            f"{BASE_URL}/{model}:batchEmbedContents",
            {
                "requests": [
                    {
                        "model": model,
                        "content": {"parts": [{"text": text}]},
                        "outputDimensionality": EMBEDDING_DIMENSIONS,
                    }
                    for text in texts
                ]
            },
            self._headers,
            attempts=ATTEMPTS,
            attempt_timeout=self._attempt_timeout,
        )
        embeddings = data.get("embeddings")
        if not isinstance(embeddings, list):
            raise ProviderError("provider_unavailable")
        usage = data.get("usageMetadata") or {}
        return Embeddings([e.get("values", []) for e in embeddings], int(usage.get("promptTokenCount") or 0))

    async def complete(
        self,
        system: str,
        turns: list[Turn],
        max_output_tokens: int,
        json_schema: dict[str, Any] | None = None,
    ) -> Completion:
        config: dict[str, Any] = {
            "maxOutputTokens": max_output_tokens + THINKING_MARGIN_TOKENS,
            "thinkingConfig": {"thinkingLevel": "low"},
        }
        if json_schema:
            config["responseMimeType"] = "application/json"
            config["responseJsonSchema"] = json_schema
        data = await post_json(
            self._client,
            f"{BASE_URL}/models/{self.chat_model}:generateContent",
            {
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": [
                    {
                        "role": "model" if t.role == "assistant" else "user",
                        "parts": [{"text": t.content}],
                    }
                    for t in turns
                ],
                "generationConfig": config,
            },
            self._headers,
            attempts=ATTEMPTS,
            attempt_timeout=self._attempt_timeout,
        )
        candidates = data.get("candidates") or []
        if not candidates:
            # Aucun candidat : la demande a été refusée par les filtres de sécurité du fournisseur.
            raise ProviderError("blocked")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(str(p.get("text", "")) for p in parts if not p.get("thought"))
        if not text.strip():
            raise ProviderError("blocked")
        usage = data.get("usageMetadata") or {}
        return Completion(
            text,
            int(usage.get("promptTokenCount") or 0),
            int(usage.get("candidatesTokenCount") or 0) + int(usage.get("thoughtsTokenCount") or 0),
        )
