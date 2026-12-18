"""Tiny fuzzy-matching helpers (standard library only; receipts are messy)."""

from __future__ import annotations

import re
from difflib import SequenceMatcher


def norm(text: str) -> str:
    """Lowercase and collapse whitespace: 'Kunafa     24.00' -> 'kunafa 24.00'."""
    return re.sub(r"\s+", " ", text).strip().lower()


def ratio(a: str, b: str) -> float:
    return SequenceMatcher(None, norm(a), norm(b)).ratio()


def partial_ratio(short: str, long: str) -> float:
    """Best match of `short` against any same-length window of `long` (0..1)."""
    a, b = norm(short), norm(long)
    if not a or not b:
        return 0.0
    if len(a) > len(b):
        a, b = b, a
    if a in b:
        return 1.0
    best = 0.0
    for i in range(len(b) - len(a) + 1):
        best = max(best, SequenceMatcher(None, a, b[i : i + len(a)]).ratio())
    return best


def same_line(extracted: str, printed: str, threshold: float = 0.85) -> bool:
    """Does a source_line the LLM quoted correspond to a printed receipt line?

    Accepts small OCR/spacing differences, and a quote that joins a wrapped
    line ('Croissant (Almond) 14.00' vs the printed '(Almond)   14.00').
    """
    a, b = norm(extracted), norm(printed)
    if len(b) < 4:
        return False
    return ratio(a, b) >= threshold or (len(b) >= 8 and b in a) or (len(a) >= 8 and a in b)
