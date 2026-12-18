"""Chaos Mode: deliberately break the LLM's FIRST answer so the audience can
watch the validators catch it and the retry fix it. Seeded -> reproducible.
"""

from __future__ import annotations

import copy
import random

RECEIPT_CORRUPTIONS = ["drop_item", "swap_digits", "change_quantity", "nudge_total", "rename_item", "change_currency"]
SPLIT_CORRUPTIONS = ["double_assign", "drop_assignment", "invent_person"]


def _swap_two_digits(value: str) -> str | None:
    """'85.00' -> '58.00'. Returns None if no two adjacent digits differ."""
    chars = list(value)
    digits = [i for i, c in enumerate(chars) if c.isdigit()]
    for a, b in zip(digits, digits[1:]):
        if chars[a] != chars[b]:
            chars[a], chars[b] = chars[b], chars[a]
            return "".join(chars)
    return None


def corrupt_receipt(raw: dict, rng: random.Random, kind: str | None = None) -> tuple[dict, str]:
    r = copy.deepcopy(raw)
    items = r.get("items") or []
    kind = kind or rng.choice(RECEIPT_CORRUPTIONS)
    if not items:
        return r, "none"
    i = rng.randrange(len(items))

    if kind == "drop_item":
        items.pop(i)
    elif kind == "swap_digits":
        for j in [i] + list(range(len(items))):
            swapped = _swap_two_digits(items[j]["line_total"])
            if swapped:
                items[j]["line_total"] = swapped
                break
    elif kind == "change_quantity":
        priced = [j for j, it in enumerate(items) if it.get("unit_price")]
        if priced:  # quantity errors are only detectable where a unit price is printed
            items[rng.choice(priced)]["quantity"] += 1
        else:
            return corrupt_receipt(raw, rng, "drop_item")
    elif kind == "nudge_total":
        r["total"] = f"{float(r['total']) + 1:.2f}"
    elif kind == "rename_item":
        items[i]["name"] = "Lobster Thermidor"
    elif kind == "change_currency":
        r["currency"] = "USD" if r.get("currency") != "USD" else "EUR"
    return r, kind


def corrupt_split(raw: dict, rng: random.Random, kind: str | None = None) -> tuple[dict, str]:
    p = copy.deepcopy(raw)
    assignments = p.get("assignments") or []
    kind = kind or rng.choice(SPLIT_CORRUPTIONS)
    if not assignments:
        return p, "none"
    i = rng.randrange(len(assignments))

    if kind == "double_assign":
        assignments.append(copy.deepcopy(assignments[i]))
    elif kind == "drop_assignment":
        assignments.pop(i)
    elif kind == "invent_person":
        assignments[i]["shares"][0]["person"] = "Zed"
    return p, kind
