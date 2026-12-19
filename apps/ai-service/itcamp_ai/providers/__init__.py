import httpx

from ..settings import Settings
from .base import Provider
from .gemini import GeminiProvider
from .ollama import OllamaProvider


def build_provider(settings: Settings, client: httpx.AsyncClient) -> Provider:
    if settings.provider == "gemini":
        return GeminiProvider(settings, client)
    return OllamaProvider(settings, client)
