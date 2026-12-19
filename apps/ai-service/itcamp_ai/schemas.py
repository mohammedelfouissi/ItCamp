"""Contrat HTTP avec l'API ItCamp : champs bornés, champs inconnus refusés."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Language = Literal["fr", "en", "ar"]
Level = Literal["beginner", "intermediate", "advanced"]
Mode = Literal["ask", "summary", "exercises", "explain_error", "revision_plan"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmbedItem(Strict):
    title: str = Field(default="", max_length=400)
    text: Annotated[Text, Field(max_length=8000)]


class EmbedRequest(Strict):
    purpose: Literal["query", "document"]
    items: list[EmbedItem] = Field(min_length=1, max_length=32)


class EmbedResponse(BaseModel):
    model: str
    vectors: list[list[float]]
    input_tokens: int


class Passage(Strict):
    title: str = Field(max_length=400)
    text: Annotated[Text, Field(max_length=16000)]


class HistoryTurn(Strict):
    role: Literal["user", "assistant"]
    content: Annotated[Text, Field(max_length=12000)]


class AnswerRequest(Strict):
    mode: Mode
    question: str = Field(default="", max_length=6000)
    language: Language
    level: Level = "beginner"
    history: list[HistoryTurn] = Field(default_factory=list, max_length=8)
    passages: list[Passage] = Field(min_length=1, max_length=12)


class AnswerResponse(BaseModel):
    answer: str
    #: Numéros (à partir de 1) des passages réellement cités.
    citations: list[int]
    #: Faux si le modèle déclare que les passages ne suffisent pas.
    sufficient: bool
    model: str
    input_tokens: int
    output_tokens: int


class GenerateRequest(Strict):
    kind: Literal["questions", "flashcards"]
    count: int = Field(ge=1, le=10)
    language: Language
    difficulty: Literal["EASY", "MEDIUM", "HARD"] = "MEDIUM"
    title: str = Field(max_length=400)
    text: Annotated[Text, Field(max_length=16000)]


class GeneratedQuestion(BaseModel):
    type: Literal["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"]
    prompt: Annotated[Text, Field(max_length=2000)]
    options: list[Annotated[Text, Field(max_length=500)]] = Field(max_length=6)
    correct: list[Annotated[int, Field(ge=0)]] = Field(min_length=1, max_length=6)
    explanation: str = Field(default="", max_length=2000)


class GeneratedFlashcard(BaseModel):
    front: Annotated[Text, Field(max_length=1000)]
    back: Annotated[Text, Field(max_length=2000)]


class GenerateResponse(BaseModel):
    questions: list[GeneratedQuestion] = Field(default_factory=list)
    flashcards: list[GeneratedFlashcard] = Field(default_factory=list)
    #: Éléments produits par le modèle mais écartés car invalides.
    rejected: int
    model: str
    input_tokens: int
    output_tokens: int


class InfoResponse(BaseModel):
    provider: str
    external: bool
    chat_model: str
    embedding_model: str
