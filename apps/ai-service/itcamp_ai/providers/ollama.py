"""Ollama : modèles locaux, aucun texte ne quitte l'infrastructure."""

from typing import Any

import httpx

from ..settings import EMBEDDING_DIMENSIONS, Settings
from .base import Completion, Embeddings, ProviderError, Turn
from .http import post_json

CONTEXT_TOKENS = 8192


class OllamaProvider:
    name = "ollama"
    external = False

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._client = client
        self._url = settings.ollama_url.rstrip("/")
        self.chat_model = settings.ollama_chat_model
        self.embedding_model = settings.ollama_embedding_model

    async def embed(self, texts: list[str]) -> Embeddings:
        data = await post_json(
            self._client,
            f"{self._url}/api/embed",
            {
                "model": self.embedding_model,
                "input": texts,
                "dimensions": EMBEDDING_DIMENSIONS,
                "truncate": True,
            },
            {},
        )
        vectors = data.get("embeddings")
        if not isinstance(vectors, list):
            raise ProviderError("provider_unavailable")
        return Embeddings(vectors, int(data.get("prompt_eval_count") or 0))

    async def complete(
        self,
        system: str,
        turns: list[Turn],
        max_output_tokens: int,
        json_schema: dict[str, Any] | None = None,
    ) -> Completion:
        payload: dict[str, Any] = {
            "model": self.chat_model,
            "stream": False,
            "messages": [
                {"role": "system", "content": system},
                *({"role": t.role, "content": t.content} for t in turns),
            ],
            "options": {
                "temperature": 0.2,
                "num_predict": max_output_tokens,
                "num_ctx": CONTEXT_TOKENS,
            },
        }
        if json_schema:
            payload["format"] = json_schema
        data = await post_json(self._client, f"{self._url}/api/chat", payload, {})
        message = data.get("message")
        text = message.get("content") if isinstance(message, dict) else None
        if not isinstance(text, str) or not text.strip():
            raise ProviderError("provider_unavailable")
        return Completion(text, int(data.get("prompt_eval_count") or 0), int(data.get("eval_count") or 0))
