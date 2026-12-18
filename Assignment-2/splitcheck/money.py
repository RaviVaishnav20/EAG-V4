"""Money helpers. All money is Decimal, never float.

Why: 0.1 + 0.2 != 0.3 in floating point. On a bill that becomes a missing fil.
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

# Currency -> number of decimal places (its "minor unit").
CURRENCIES: dict[str, int] = {"AED": 2, "USD": 2, "EUR": 2, "GBP": 2, "INR": 2, "JPY": 0}

# Rounding difference allowed in every arithmetic check.
TOLERANCE = Decimal("0.02")


def to_decimal(value: object) -> Decimal | None:
    """'1,250.00' -> Decimal('1250.00'). Returns None if it isn't a number."""
    if value is None:
        return None
    text = str(value).replace(",", "").strip()
    try:
        d = Decimal(text)
    except InvalidOperation:
        return None
    return d if d.is_finite() else None


def decimals_of(d: Decimal) -> int:
    """Number of digits after the decimal point: 12.50 -> 2, 12 -> 0."""
    exp = d.as_tuple().exponent
    return -exp if isinstance(exp, int) and exp < 0 else 0


def fmt(d: Decimal, places: int = 2) -> str:
    return f"{d:,.{places}f}"


def close(a: Decimal, b: Decimal, tol: Decimal = TOLERANCE) -> bool:
    return abs(a - b) <= tol


# A "number-looking" token. It may contain OCR confusions (O for 0, l/I for 1).
_TOKEN = re.compile(r"(?<![A-Za-z])[\dOolI][\dOolI,]*(?:\.[\dOolI]+)?")


def numbers_in(text: str) -> set[Decimal]:
    """Every number printed in a line, OCR noise tolerated.

    'Flat White  Qty 3  54.OO' -> {3, 54.00}; '1,250.00' -> {1250.00}.
    Comparison is by value, so 12.5 and 12.50 are the same number.
    """
    found: set[Decimal] = set()
    for tok in _TOKEN.findall(text):
        if not any(ch.isdigit() for ch in tok):
            continue  # a plain word such as "lol", not a number
        cleaned = tok.translate(str.maketrans("OolI", "0011"))
        d = to_decimal(cleaned)
        if d is not None:
            found.add(d)
    return found
