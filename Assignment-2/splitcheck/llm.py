"""LLM providers behind one tiny interface: generate(system, user, schema) -> dict.

- AnthropicProvider: real Claude call (Anthropic API or Microsoft Foundry) using native structured outputs
  (output_config.format = JSON schema), so the reply is always JSON.
- MockProvider: scripted, deterministic answers so everything runs offline.

Note: structured outputs guarantee the *shape* of the JSON, not that the
*content* is right. That is what the validators are for.
"""

from __future__ import annotations

import json
from typing import Any, Callable, Protocol, Union

from pydantic import BaseModel


class LLMUnavailable(Exception):
    """The provider could not be reached (network, auth, rate limit...)."""


class LLMProvider(Protocol):
    name: str

    def generate(self, system: str, user: str, schema: dict[str, Any]) -> dict[str, Any]: ...


# ---------------------------------------------------------------- schema helper
def strict_json_schema(model: type[BaseModel]) -> dict[str, Any]:
    """Pydantic model -> JSON schema in the strict form structured outputs expect:
    every object closed (additionalProperties: false) and every property required.
    Constraints such as 'quantity > 0' are NOT put in the schema on purpose:
    they are checked by our own Layer 1 so the error can be fed back to the LLM.
    """

    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            node = {k: walk(v) for k, v in node.items() if k not in ("title", "default")}
            if node.get("type") == "object" and "properties" in node:
                node["additionalProperties"] = False
                node["required"] = list(node["properties"].keys())
            return node
        if isinstance(node, list):
            return [walk(x) for x in node]
        return node

    return walk(model.model_json_schema())


# ---------------------------------------------------------------- Anthropic
class AnthropicProvider:
    name = "anthropic"

    def __init__(self, model: str, timeout: int = 60, api_retries: int = 2,
                 foundry_endpoint: str | None = None, foundry_api_key: str | None = None) -> None:
        import anthropic  # imported lazily so mock mode needs no SDK setup

        self._anthropic = anthropic
        # The SDK retries network errors / 429 / 5xx with backoff by itself.
        # These retries are NOT validation attempts.
        if foundry_endpoint:
            # Claude on Microsoft Foundry: same Messages API, different client class.
            # `model` is the Foundry deployment name.
            self.name = "foundry"
            self.client = anthropic.AnthropicFoundry(base_url=foundry_endpoint, api_key=foundry_api_key,
                                                     timeout=timeout, max_retries=api_retries)
        else:
            self.client = anthropic.Anthropic(timeout=timeout, max_retries=api_retries)
        self.model = model

    def generate(self, system: str, user: str, schema: dict[str, Any]) -> dict[str, Any]:
        a = self._anthropic
        try:
            response = self.client.messages.create(
                model=self.model,
                max_tokens=16000,
                system=system,
                messages=[{"role": "user", "content": user}],
                output_config={"format": {"type": "json_schema", "schema": schema}},
            )
        except a.AuthenticationError as e:
            raise LLMUnavailable(f"Authentication failed - check your API key ({e.status_code}).") from e
        except a.RateLimitError as e:
            raise LLMUnavailable("Rate limited by the LLM provider, even after retries.") from e
        except a.APIStatusError as e:
            raise LLMUnavailable(f"LLM provider returned HTTP {e.status_code}.") from e
        except a.APIConnectionError as e:  # includes timeouts
            raise LLMUnavailable("Could not reach the LLM provider (network or timeout).") from e

        if response.stop_reason == "refusal":
            raise LLMUnavailable("The model declined this request.")
        text = next((b.text for b in response.content if b.type == "text"), "")
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            # Let Layer 1 report it as a normal, retryable error.
            return {"__unparseable__": text[:500]}


# ---------------------------------------------------------------- Mock
# A scripted response is either a dict, or a function of the prompt (used to
# react to an answer the user gave, e.g. "Sara had the Mint Lemonade").
Scripted = Union[dict[str, Any], Callable[[str], dict[str, Any]]]


class MockProvider:
    """Returns scripted responses in order; repeats the last one when it runs out.

    `calls` records every prompt, so tests can assert that the retry feedback
    really reached the "LLM".
    """

    name = "mock"

    def __init__(self, responses: list[Scripted] | None = None, fail_with: str | None = None) -> None:
        self.responses = list(responses or [])
        self.fail_with = fail_with
        self.calls: list[str] = []
        self._i = 0

    def generate(self, system: str, user: str, schema: dict[str, Any]) -> dict[str, Any]:
        self.calls.append(user)
        if self.fail_with:
            raise LLMUnavailable(self.fail_with)
        if not self.responses:
            raise LLMUnavailable(
                "Mock mode only knows the bundled samples. "
                "Set ANTHROPIC_API_KEY to use your own receipt."
            )
        item = self.responses[min(self._i, len(self.responses) - 1)]
        self._i += 1
        result = item(user) if callable(item) else item
        return json.loads(json.dumps(result))  # deep copy: callers may mutate it
