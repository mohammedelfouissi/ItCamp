"""Appel HTTP commun : toute erreur devient un `ProviderError` sans détail (clé, URL, corps)."""

import asyncio
import logging
from typing import Any

import httpx

from .base import ProviderError

RETRY_PAUSE_SECONDS = 1.0
logger = logging.getLogger("itcamp_ai.provider")


async def post_json(
    client: httpx.AsyncClient,
    url: str,
    payload: dict[str, Any],
    headers: dict[str, str],
    *,
    attempts: int = 1,
    attempt_timeout: float | None = None,
) -> dict[str, Any]:
    """`attempts` > 1 : relance après un délai dépassé ou un 503 (jamais après un 429, qui signale un quota)."""
    response: httpx.Response | None = None
    for attempt in range(1, attempts + 1):
        try:
            response = await client.post(
                url,
                json=payload,
                headers=headers,
                timeout=httpx.USE_CLIENT_DEFAULT if attempt_timeout is None else attempt_timeout,
            )
            if response.status_code != 503:
                break
        except httpx.HTTPError as error:
            response = None
            logger.warning("fournisseur injoignable (essai %d) : %s", attempt, type(error).__name__)
        if attempt < attempts:
            await asyncio.sleep(RETRY_PAUSE_SECONDS)
    if response is None:
        raise ProviderError("provider_unavailable")
    if response.status_code in (429, 503):
        logger.warning("fournisseur saturé : %s", response.status_code)
        raise ProviderError("provider_busy")
    if response.status_code != 200:
        logger.warning("fournisseur en erreur : %s", response.status_code)
        raise ProviderError("provider_unavailable")
    try:
        data = response.json()
    except ValueError:
        raise ProviderError("provider_unavailable") from None
    if not isinstance(data, dict):
        raise ProviderError("provider_unavailable")
    return data
