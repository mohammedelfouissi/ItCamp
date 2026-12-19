"""Interface commune des fournisseurs (FR-AI-3) : en ajouter un ne change ni les prompts ni l'API."""

from dataclasses import dataclass
from typing import Any, Literal, Protocol

type ErrorCode = Literal["provider_unavailable", "provider_busy", "blocked"]


class ProviderError(Exception):
    """Échec du fournisseur. `code` est stable et ne contient jamais le détail technique ni la clé."""

    def __init__(self, code: ErrorCode) -> None:
        super().__init__(code)
        self.code = code


@dataclass(frozen=True, slots=True)
class Turn:
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True, slots=True)
class Completion:
    text: str
    input_tokens: int
    output_tokens: int


@dataclass(frozen=True, slots=True)
class Embeddings:
    vectors: list[list[float]]
    input_tokens: int


class Provider(Protocol):
    name: str
    #: Vrai si les textes quittent l'infrastructure d'ItCamp (affiché aux utilisateurs).
    external: bool
    chat_model: str
    embedding_model: str

    async def embed(self, texts: list[str]) -> Embeddings: ...

    async def complete(
        self,
        system: str,
        turns: list[Turn],
        max_output_tokens: int,
        json_schema: dict[str, Any] | None = None,
    ) -> Completion: ...
