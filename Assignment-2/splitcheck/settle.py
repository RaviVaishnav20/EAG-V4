"""Settlement: who pays what, computed by deterministic code (never by the LLM).

Works in exact fractions, then rounds to the currency's minor unit (fils /
cents) with the LARGEST-REMAINDER method, so that

        sum(person totals) == receipt total      EXACTLY, to the last fil.

Example: AED 10.00 split three ways -> 3.34 + 3.33 + 3.33 (not 3.33 x 3 = 9.99).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from decimal import Decimal
from fractions import Fraction
from typing import Any

from .money import CURRENCIES, to_decimal


class SettlementBug(Exception):
    """The exact-sum invariant broke. That is a bug in our code, not the AI's."""


def resolve_person(name: str, people: list[str], payer: str) -> str | None:
    """Map a name from the plan onto the group. 'I'/'me' -> the payer."""
    key = name.strip().lower()
    if key in {"i", "me", "my", "myself", "mine"}:
        key = payer.lower()
    return next((p for p in people if p.lower() == key), None)


@dataclass
class PersonShare:
    person: str
    items: list[tuple[str, str, Decimal]] = field(default_factory=list)  # (item, fraction, amount)
    items_subtotal: Fraction = Fraction(0)
    charges: Fraction = Fraction(0)
    discounts: Fraction = Fraction(0)
    total: Decimal = Decimal(0)

    def as_dict(self) -> dict[str, Any]:
        r = lambda f: f"{float(f):.2f}"  # noqa: E731 - display only
        return {"person": self.person,
                "items": [{"item": n, "share": s, "amount": f"{a:.2f}"} for n, s, a in self.items],
                "items_subtotal": r(self.items_subtotal), "charges": r(self.charges),
                "discounts": r(self.discounts), "total": f"{self.total}"}


def _frac(value: str | None) -> Fraction:
    d = to_decimal(value)
    return Fraction(d) if d is not None else Fraction(0)


def settle(receipt: dict, plan: dict, people: list[str], payer: str) -> list[PersonShare]:
    places = CURRENCIES.get(receipt["currency"], 2)
    unit = Fraction(1, 10**places)
    items, charges, discounts = receipt["items"], receipt["charges"], receipt["discounts"]

    names = list(people)
    shares: dict[str, PersonShare] = {p: PersonShare(p) for p in names}

    def person(name: str) -> PersonShare:
        p = resolve_person(name, names, payer) or name
        if p not in shares:  # only reachable when validation was switched off
            names.append(p)
            shares[p] = PersonShare(p)
        return shares[p]

    # 1) items, by weight
    for a in plan["assignments"]:
        idx = a["item_index"]
        if not 0 <= idx < len(items) or not a["shares"]:
            continue
        item = items[idx]
        weight_sum = sum(s["weight"] for s in a["shares"]) or 1
        for s in a["shares"]:
            fraction = Fraction(s["weight"], weight_sum)
            amount = _frac(item["line_total"]) * fraction
            ps = person(s["person"])
            ps.items_subtotal += amount
            label = "all" if fraction == 1 else f"{fraction.numerator}/{fraction.denominator}"
            ps.items.append((item["name"], label, Decimal(amount.numerator) / Decimal(amount.denominator)))

    items_total = sum((ps.items_subtotal for ps in shares.values()), Fraction(0))

    def split_by_items(amount: Fraction) -> dict[str, Fraction]:
        if items_total == 0:
            return {p: amount / len(names) for p in names}
        return {p: amount * shares[p].items_subtotal / items_total for p in names}

    # 2) charges: proportional to what you ate, equally, or one person covers it
    overrides = {o["charge_index"]: o["person"] for o in plan.get("payer_overrides", [])}
    for j, c in enumerate(charges):
        amount = _frac(c["amount"])
        if j in overrides:
            person(overrides[j]).charges += amount
        elif plan.get("charges_policy") == "equal":
            for p in names:
                shares[p].charges += amount / len(names)
        else:
            for p, part in split_by_items(amount).items():
                shares[p].charges += part

    # 3) discounts: proportional to what you ate
    for dsc in discounts:
        for p, part in split_by_items(_frac(dsc["amount"])).items():
            shares[p].discounts += part

    exact = {p: s.items_subtotal + s.charges - s.discounts for p, s in shares.items()}

    # 4) If the receipt's own printed total differs (a source mistake), we
    #    split the PRINTED total, scaling everyone's share proportionally.
    total = _frac(receipt["total"])
    computed = sum(exact.values(), Fraction(0))
    if computed and computed != total:
        exact = {p: v * total / computed for p, v in exact.items()}

    # 5) Largest remainder: round down, then hand the leftover fils to the
    #    people with the biggest fractional parts.
    total_units = round(total / unit)
    units = {p: v / unit for p, v in exact.items()}
    floors = {p: math.floor(u) for p, u in units.items()}
    leftover = total_units - sum(floors.values())
    by_remainder = sorted(names, key=lambda p: (-(units[p] - floors[p]), names.index(p)))
    for p in by_remainder[:leftover]:
        floors[p] += 1

    q = Decimal(1).scaleb(-places)
    for p in names:
        shares[p].total = (Decimal(floors[p]) * q).quantize(q)

    # 6) The invariant. If this ever fails it is OUR bug: surface it loudly.
    if sum(floors.values()) != total_units:
        raise SettlementBug(f"Shares add up to {sum(floors.values())} units, total is {total_units}.")
    return [shares[p] for p in names]


def whatsapp_text(receipt: dict, breakdown: list[PersonShare]) -> str:
    cur = receipt["currency"]
    width = max(len(b.person) for b in breakdown)
    amounts = [f"{b.total:,.2f}" for b in breakdown]
    amt_w = max(len(a) for a in amounts)
    lines = [f"🧾 {receipt.get('merchant_name') or 'Receipt'} · Total {cur} {to_decimal(receipt['total']):,.2f}"]
    lines += [f"{b.person:<{width}}  {cur} {a:>{amt_w}}" for b, a in zip(breakdown, amounts)]
    lines.append("Split with SplitCheck ✅ maths verified")
    return "\n".join(lines)
