"""The generic validate-and-retry engine. Written once, used by both steps.

A new use case only needs an LLMTask: a schema, a prompt and validators.

    for attempt in 1..MAX_ATTEMPTS:
        raw = LLM(prompt + feedback from last attempt)
        (chaos mode: corrupt attempt 1 on purpose)
        early exit?            -> stop, it's an answer, not an error
        issues = validators(raw)
        no errors?             -> success (warnings are reported, never retried)
        feedback = errors      -> try again
    out of attempts            -> task decides: failed / source mistake / ask user
"""

from __future__ import annotations

import json
import random
import time
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel

from .config import Settings
from .issues import AttemptLog, Failure, Question, StepResult, ValidationIssue
from .llm import LLMProvider, LLMUnavailable, strict_json_schema


@dataclass
class Outcome:
    """What a task decides at the end of a run (the engine fills in the rest)."""

    status: str
    data: dict[str, Any] | None = None
    user_message: str = ""
    questions: list[Question] = field(default_factory=list)
    failure: Failure | None = None
    warnings: list[ValidationIssue] = field(default_factory=list)


class LLMTask:
    """Everything that is specific to one step. Subclasses override these."""

    step: str = ""
    output_model: type[BaseModel]
    system_prompt: str = ""

    def input_text(self) -> str:
        """The user-supplied text, checked for size before any LLM call."""
        raise NotImplementedError

    def build_prompt(self, feedback: list[ValidationIssue], previous: dict | None) -> str:
        raise NotImplementedError

    def validate(self, raw: dict, layers: frozenset[int]) -> list[ValidationIssue]:
        raise NotImplementedError

    def output_model_schema(self) -> dict[str, Any]:
        return strict_json_schema(self.output_model)

    def early_exit(self, raw: dict) -> Outcome | None:
        """A legitimate stop that is not an error (e.g. 'not a receipt')."""
        return None

    def on_success(self, raw: dict, warnings: list[ValidationIssue]) -> Outcome:
        raise NotImplementedError

    def on_exhausted(self, attempts: list[AttemptLog]) -> Outcome:
        raise NotImplementedError

    def corrupt(self, raw: dict, rng: random.Random) -> tuple[dict, str]:
        """Chaos mode: return (corrupted copy, label of the corruption)."""
        return raw, "none"


def retry_prompt(previous: dict | None, feedback: list[ValidationIssue]) -> str:
    """The part of the prompt that turns errors into a second chance."""
    if not feedback:
        return ""

    hints = "\n".join(f"- [{i.code}] {i.llm_hint or i.message}" for i in feedback)
    return (
        "\n\nYOUR PREVIOUS ANSWER FAILED VALIDATION.\n"
        f"Previous JSON:\n{json.dumps(previous, indent=2)}\n\n"
        f"Problems found:\n{hints}\n\n"
        "Fix every problem and return the corrected, COMPLETE JSON."
    )


def _input_failure(task: LLMTask, settings: Settings) -> Failure | None:
    text = task.input_text()
    if not text.strip():
        return Failure(
            reason_code="EMPTY_INPUT",
            title="There's nothing to read.",
            what_went_wrong="The input was empty.",
            what_you_can_do=["Paste the receipt text (every line) and try again."],
        )
    if len(text) > settings.max_input_chars:
        return Failure(
            reason_code="INPUT_TOO_LONG",
            title="That input is too long.",
            what_went_wrong=f"It has {len(text):,} characters; the limit is {settings.max_input_chars:,}.",
            what_you_can_do=["Paste only the receipt itself."],
        )
    return None


def run_validated(task: LLMTask, provider: LLMProvider, settings: Settings) -> StepResult:
    result = StepResult(step=task.step, status="failed", max_attempts=settings.max_attempts)

    # 1) Guard the input before spending any LLM call.
    if (failure := _input_failure(task, settings)) is not None:
        result.failure, result.user_message = failure, failure.title
        return result

    rng = random.Random(settings.chaos_seed)
    feedback: list[ValidationIssue] = []
    previous: dict | None = None

    for n in range(1, settings.max_attempts + 1):
        prompt = task.build_prompt(feedback, previous)
        started = time.perf_counter()
        try:
            raw = provider.generate(task.system_prompt, prompt, task.output_model_schema())
        except LLMUnavailable as e:
            # API trouble is not a validation attempt: stop with a clear message.
            result.failure = Failure(
                reason_code="LLM_UNAVAILABLE",
                title="We couldn't reach the AI service.",
                what_went_wrong=str(e),
                what_you_can_do=["Check your internet connection and API key, then try again."],
            )
            result.user_message = result.failure.title
            return result
        latency = int((time.perf_counter() - started) * 1000)

        chaos_label = None
        if settings.chaos and n == 1:
            raw, chaos_label = task.corrupt(raw, rng)

        log = AttemptLog(
            attempt=n,
            raw_output=raw,
            passed=False,
            chaos_applied=chaos_label,
            latency_ms=latency,
            feedback_sent=[i.llm_hint or i.message for i in feedback],
        )
        result.attempts.append(log)
        result.attempts_used = n

        if (early := task.early_exit(raw)) is not None:
            return _finish(result, early)

        log.issues = task.validate(raw, settings.layers)
        errors = [i for i in log.issues if i.severity == "error"]
        warnings = [i for i in log.issues if i.severity == "warning"]

        if not errors:  # warnings alone never trigger a retry
            log.passed = True
            return _finish(result, task.on_success(raw, warnings))

        feedback, previous = errors, raw

    return _finish(result, task.on_exhausted(result.attempts))


def _finish(result: StepResult, outcome: Outcome) -> StepResult:
    result.status = outcome.status  # type: ignore[assignment]
    result.data = outcome.data if outcome.status != "failed" else None
    result.user_message = outcome.user_message
    result.questions = outcome.questions
    result.failure = outcome.failure
    result.warnings = outcome.warnings
    return result
