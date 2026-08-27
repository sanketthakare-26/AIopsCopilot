from .base import BaseLLMProvider
from .openai_provider import OpenAIProvider
from .gemini_provider import GeminiProvider
from config import config

def get_llm_provider() -> BaseLLMProvider:
    provider_name = config.LLM_PROVIDER.lower()
    if provider_name == "openai":
        return OpenAIProvider()
    elif provider_name == "gemini":
        return GeminiProvider()
    else:
        # Default mock provider for local offline resilience
        return OpenAIProvider() # Default OpenAIProvider uses mock mode if no API key present
