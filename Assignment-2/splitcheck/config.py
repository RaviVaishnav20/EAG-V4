"""Settings, read from environment variables (and an optional .env file).

Kept deliberately tiny: a dataclass plus a 10-line .env reader, so there is
nothing magic to explain. The CLI and the UI override fields with
`dataclasses.replace(settings, ...)`.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def load_dotenv(path: str | Path = ".env") -> None:
    """Load KEY=VALUE lines into os.environ (existing env vars win)."""
    p = Path(path)
    if not p.exists():
        return
    for line in p.read_text().splitlines():
        line = line.split(" #", 1)[0].strip()  # allow trailing comments
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name) or default)


@dataclass(frozen=True)
class Settings:
    provider: str = "anthropic"  # anthropic | foundry | mock
    model: str = "claude-haiku-5-5"
    max_attempts: int = 2
    layers: frozenset[int] = field(default_factory=lambda: frozenset({1, 2, 3, 4}))
    chaos: bool = False
    chaos_seed: int = 42
    currency: str = "AED"
    payer_name: str = "Me"
    timeout_seconds: int = 60
    api_retries: int = 2
    max_input_chars: int = 10_000
    foundry_endpoint: str = ""
    foundry_api_key: str = field(default="", repr=False)  # never printed

    def __post_init__(self) -> None:
        if not 1 <= self.max_attempts <= 5:
            raise ValueError("MAX_ATTEMPTS must be between 1 and 5")

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv()
        layers = os.environ.get("ENABLED_LAYERS", "1,2,3,4")
        return cls(
            provider=os.environ.get("LLM_PROVIDER") or "anthropic",
            model=os.environ.get("LLM_MODEL") or "claude-haiku-5-5",
            max_attempts=_int("MAX_ATTEMPTS", 2),
            layers=parse_layers(layers),
            chaos=(os.environ.get("CHAOS_MODE", "false").lower() == "true"),
            chaos_seed=_int("CHAOS_SEED", 42),
            currency=os.environ.get("DEFAULT_CURRENCY") or "AED",
            payer_name=os.environ.get("PAYER_NAME") or "Me",
            timeout_seconds=_int("LLM_TIMEOUT_SECONDS", 60),
            api_retries=_int("API_RETRIES", 2),
            max_input_chars=_int("MAX_INPUT_CHARS", 10_000),
            foundry_endpoint=os.environ.get("FOUNDRY_CLAUDE_ENDPOINT", ""),
            foundry_api_key=os.environ.get("FOUNDRY_CLAUDE_API_KEY", ""),
        )


def parse_layers(text: str) -> frozenset[int]:
    """'1,2,3' -> {1, 2, 3}. An empty string means 'no validation at all'."""
    return frozenset(int(x) for x in text.split(",") if x.strip())
