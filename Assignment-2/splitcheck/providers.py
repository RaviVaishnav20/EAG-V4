"""Pick the LLM provider (Anthropic API, Microsoft Foundry or mock). No API key -> mock mode with a visible banner, never a crash."""

from __future__ import annotations

import os

from .config import Settings
from .llm import AnthropicProvider, LLMProvider, MockProvider, Scripted

MOCK_BANNER = "MOCK MODE: no ANTHROPIC_API_KEY found, using scripted answers for the bundled samples."


def make_provider(settings: Settings, mock_script: list[Scripted] | None = None) -> tuple[LLMProvider, str | None]:
    """Returns (provider, banner). banner is None when a real LLM is used."""
    if settings.provider == "foundry" and settings.foundry_endpoint and settings.foundry_api_key:
        return AnthropicProvider(settings.model, settings.timeout_seconds, settings.api_retries,
                                 settings.foundry_endpoint, settings.foundry_api_key), None
    if settings.provider == "anthropic" and os.environ.get("ANTHROPIC_API_KEY"):
        return AnthropicProvider(settings.model, settings.timeout_seconds, settings.api_retries), None
    if settings.provider == "foundry":
        banner = "MOCK MODE: FOUNDRY_CLAUDE_ENDPOINT / FOUNDRY_CLAUDE_API_KEY not set, using scripted answers."
    else:
        banner = MOCK_BANNER if settings.provider == "anthropic" else "MOCK MODE (LLM_PROVIDER=mock)."
    return MockProvider(mock_script), banner
