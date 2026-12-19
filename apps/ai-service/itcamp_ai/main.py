"""Application FastAPI : appelée uniquement par l'API ItCamp sur le réseau interne (TB4)."""

import asyncio
import hmac
import math
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .postprocess import items_schema, parse_items, process_answer
from .prompts import answer_prompt, clean, generate_prompt, new_tag
from .providers import build_provider
from .providers.base import Provider, ProviderError, Turn
from .schemas import (
    AnswerRequest,
    AnswerResponse,
    EmbedRequest,
    EmbedResponse,
    GeneratedFlashcard,
    GeneratedQuestion,
    GenerateRequest,
    GenerateResponse,
    InfoResponse,
)
from .settings import EMBEDDING_DIMENSIONS, Settings

MAX_BODY_BYTES = 1024 * 1024
#: Attente maximale d'une place quand toutes les requêtes simultanées sont prises.
QUEUE_SECONDS = 10


def _unit_vector(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector))
    if len(vector) != EMBEDDING_DIMENSIONS or not math.isfinite(norm) or norm == 0:
        raise ProviderError("provider_unavailable")
    return [v / norm for v in vector]


def create_app(settings: Settings | None = None, transport: httpx.AsyncBaseTransport | None = None) -> FastAPI:
    config = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        timeout = httpx.Timeout(config.request_timeout_seconds, connect=5)
        # Ni redirection ni proxy d'environnement : les seules destinations sont celles configurées.
        async with httpx.AsyncClient(
            timeout=timeout, transport=transport, follow_redirects=False, trust_env=False
        ) as client:
            app.state.provider = build_provider(config, client)
            app.state.slots = asyncio.Semaphore(config.max_concurrency)
            yield

    app = FastAPI(title="ItCamp AI", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def limit_body(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        if request.method == "POST":
            length = request.headers.get("content-length", "")
            if not length.isdigit():
                return JSONResponse({"code": "length_required"}, status_code=411)
            if int(length) > MAX_BODY_BYTES:
                return JSONResponse({"code": "payload_too_large"}, status_code=413)
        return await call_next(request)

    @app.exception_handler(ProviderError)
    async def provider_error(_: Request, error: ProviderError) -> JSONResponse:
        return JSONResponse({"code": error.code}, status_code=422 if error.code == "blocked" else 503)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_: Request, __: RequestValidationError) -> JSONResponse:
        # Le corps refusé n'est pas renvoyé : il peut contenir du texte d'utilisateur.
        return JSONResponse({"code": "invalid_request"}, status_code=400)

    async def authorize(x_internal_token: Annotated[str, Header()] = "") -> None:
        expected = config.internal_token.get_secret_value().encode()
        if not hmac.compare_digest(x_internal_token.encode(), expected):
            raise HTTPException(status_code=401, detail="unauthorized")

    @asynccontextmanager
    async def slot() -> AsyncIterator[Provider]:
        slots: asyncio.Semaphore = app.state.slots
        try:
            await asyncio.wait_for(slots.acquire(), QUEUE_SECONDS)
        except TimeoutError:
            raise ProviderError("provider_busy") from None
        try:
            yield app.state.provider
        finally:
            slots.release()

    guarded = [Depends(authorize)]

    @app.get("/health/live")
    async def live() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/v1/info", dependencies=guarded)
    async def info() -> InfoResponse:
        provider: Provider = app.state.provider
        return InfoResponse(
            provider=provider.name,
            external=provider.external,
            chat_model=provider.chat_model,
            embedding_model=provider.embedding_model,
        )

    @app.post("/v1/embeddings", dependencies=guarded)
    async def embeddings(body: EmbedRequest) -> EmbedResponse:
        # Préfixes de tâche documentés, communs à gemini-embedding-2 et embeddinggemma.
        texts = [
            f"task: search result | query: {clean(i.text)}"
            if body.purpose == "query"
            else f"title: {clean(i.title) or 'none'} | text: {clean(i.text)}"
            for i in body.items
        ]
        async with slot() as provider:
            result = await provider.embed(texts)
        if len(result.vectors) != len(texts):
            raise ProviderError("provider_unavailable")
        return EmbedResponse(
            model=provider.embedding_model,
            vectors=[_unit_vector(v) for v in result.vectors],
            input_tokens=result.input_tokens,
        )

    @app.post("/v1/answer", dependencies=guarded)
    async def answer(body: AnswerRequest) -> AnswerResponse:
        tag = new_tag()
        system, user = answer_prompt(body, tag)
        turns = [Turn(h.role, clean(h.content)) for h in body.history] + [Turn("user", user)]
        async with slot() as provider:
            result = await provider.complete(system, turns, config.max_output_tokens)
        text, citations, sufficient = process_answer(result.text, len(body.passages), tag)
        return AnswerResponse(
            answer=text,
            citations=citations,
            sufficient=sufficient,
            model=provider.chat_model,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
        )

    @app.post("/v1/generate", dependencies=guarded)
    async def generate(body: GenerateRequest) -> GenerateResponse:
        system, user = generate_prompt(body, new_tag())
        async with slot() as provider:
            result = await provider.complete(
                system, [Turn("user", user)], config.max_output_tokens * 2, items_schema(body.kind)
            )
        questions: list[GeneratedQuestion] = []
        flashcards: list[GeneratedFlashcard] = []
        if body.kind == "questions":
            questions, rejected = parse_items(result.text, GeneratedQuestion, body.count)
        else:
            flashcards, rejected = parse_items(result.text, GeneratedFlashcard, body.count)
        return GenerateResponse(
            questions=questions,
            flashcards=flashcards,
            rejected=rejected,
            model=provider.chat_model,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
        )

    return app
