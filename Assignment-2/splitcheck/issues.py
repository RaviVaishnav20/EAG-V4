"""The shapes that every step returns: issues, attempts and the StepResult envelope."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

Severity = Literal["error", "warning"]
Status = Literal["success", "success_with_warnings", "needs_user_input", "failed"]


class ValidationIssue(BaseModel):
    """One thing a validator noticed.

    severity="error"   -> the AI's output is wrong  -> retry.
    severity="warning" -> output is right but notable -> report, never retry.
    """

    layer: int
    field: str
    severity: Severity
    code: str
    message: str  # for humans
    llm_hint: str = ""  # instruction sent back to the LLM on retry


class AttemptLog(BaseModel):
    attempt: int
    raw_output: dict[str, Any] | None
    issues: list[ValidationIssue] = []
    passed: bool
    chaos_applied: str | None = None
    latency_ms: int = 0
    feedback_sent: list[str] = []  # the hints this attempt was given


class Failure(BaseModel):
    reason_code: str
    title: str
    what_went_wrong: str
    what_you_can_do: list[str] = []


class Question(BaseModel):
    """A deterministic question for the user (never written by the LLM)."""

    kind: Literal["who_had", "who_is"]
    text: str
    subject: str  # item name or unknown person name
    item_index: int | None = None
    options: list[str]


class StepResult(BaseModel):
    """Same envelope for every step, in CLI and UI.

    Rule: when status == "failed", data is None. Unverified numbers are
    only visible inside `attempts`, for debugging.
    """

    request_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    step: Literal["receipt", "split"]
    status: Status
    attempts_used: int = 0
    max_attempts: int = 0
    data: dict[str, Any] | None = None
    attempts: list[AttemptLog] = []
    warnings: list[ValidationIssue] = []
    questions: list[Question] = []
    user_message: str = ""
    failure: Failure | None = None
