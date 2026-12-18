"""Bundled demo data: fictional receipts, split cases, and the scripted answers
the MockProvider gives for each, so every outcome can be shown offline.

Each mock script is a list: answer for attempt 1, attempt 2, ... (the last one
repeats). A script entry can be a function of the prompt, so the "LLM" can
react to an answer the user clicked.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .llm import Scripted


def _line(text: str, starts: str) -> str:
    """The printed receipt line that starts with `starts` (what an honest LLM would quote)."""
    return next(ln.strip() for ln in text.splitlines() if ln.strip().startswith(starts))


def _item(text: str, name: str, total: str, starts: str, qty: int = 1, unit: str | None = None) -> dict:
    return {"name": name, "quantity": qty, "unit_price": unit, "line_total": total, "source_line": _line(text, starts)}


def _receipt(text: str, merchant: str, items: list[dict], subtotal: str, charges: list[dict],
             total: str, total_starts: str, discounts: list[dict] | None = None, currency: str = "AED") -> dict:
    return {"is_receipt": True, "merchant_name": merchant, "currency": currency, "items": items,
            "subtotal": subtotal, "subtotal_source_line": _line(text, "Subtotal") if "Subtotal" in text
            else _line(text, "SUBTOTAL"), "charges": charges, "discounts": discounts or [],
            "total": total, "total_source_line": _line(text, total_starts)}


@dataclass
class ReceiptSample:
    id: str
    title: str
    text: str
    mock: list[Scripted]
    what_to_expect: str


@dataclass
class SplitSample:
    id: str
    title: str
    receipt_id: str
    people: list[str]
    instructions: str
    mock: list[Scripted]
    what_to_expect: str
    expected_totals: dict[str, str] = field(default_factory=dict)


# ============================================================ receipts
AL_NOOR = """AL NOOR GRILL
Marina Walk, Dubai
TRN 100234567800003
Date: 15/12/2026   Table 7
--------------------------------
Mixed Grill Platter        85.00
Chicken Shawarma x2 @ 12.50 25.00
Fattoush Salad             22.00
Mint Lemonade x2 @ 18.00   36.00
Kunafa                     24.00
--------------------------------
Subtotal                  192.00
Service Charge 10%         19.20
VAT 5%                      9.60
--------------------------------
TOTAL AED                 220.80
Paid by Card              220.80
Thank you! Come again"""

AL_NOOR_JSON = _receipt(
    AL_NOOR, "Al Noor Grill",
    [_item(AL_NOOR, "Mixed Grill Platter", "85.00", "Mixed Grill"),
     _item(AL_NOOR, "Chicken Shawarma", "25.00", "Chicken Shawarma", 2, "12.50"),
     _item(AL_NOOR, "Fattoush Salad", "22.00", "Fattoush"),
     _item(AL_NOOR, "Mint Lemonade", "36.00", "Mint Lemonade", 2, "18.00"),
     _item(AL_NOOR, "Kunafa", "24.00", "Kunafa")],
    "192.00",
    [{"label": "Service Charge", "rate_percent": "10", "amount": "19.20", "source_line": _line(AL_NOOR, "Service")},
     {"label": "VAT", "rate_percent": "5", "amount": "9.60", "source_line": _line(AL_NOOR, "VAT")}],
    "220.80", "TOTAL",
)

SEA_BREEZE = """SEA BREEZE SEAFOOD
Corniche Road, Abu Dhabi
Grilled Hammour           68.00
Prawn Biryani             46.00
Calamari                  28.00
Subtotal                 142.00
VAT 5%                     7.10
Total AED                149.10
CASH                     150.00
CHANGE                     0.90"""

SEA_BREEZE_JSON = _receipt(
    SEA_BREEZE, "Sea Breeze Seafood",
    [_item(SEA_BREEZE, "Grilled Hammour", "68.00", "Grilled"),
     _item(SEA_BREEZE, "Prawn Biryani", "46.00", "Prawn"),
     _item(SEA_BREEZE, "Calamari", "28.00", "Calamari")],
    "142.00",
    [{"label": "VAT", "rate_percent": "5", "amount": "7.10", "source_line": _line(SEA_BREEZE, "VAT")}],
    "149.10", "Total",
)
SEA_BREEZE_SLIP = {**SEA_BREEZE_JSON, "subtotal": "124.00"}  # the LLM transposed two digits

DESERT_ROSE = """DESERT ROSE DINER
Al Barsha, Dubai
Club Sandwich             32.00
Truffle Fries             27.00
Iced Karak x2 @ 9.00      18.00
Cheesecake                26.00
Subtotal                 103.00
VAT 5%                     5.15
TOTAL AED                108.15"""

_DESERT_ROSE_FULL = _receipt(
    DESERT_ROSE, "Desert Rose Diner",
    [_item(DESERT_ROSE, "Club Sandwich", "32.00", "Club"),
     _item(DESERT_ROSE, "Truffle Fries", "27.00", "Truffle"),
     _item(DESERT_ROSE, "Iced Karak", "18.00", "Iced Karak", 2, "9.00"),
     _item(DESERT_ROSE, "Cheesecake", "26.00", "Cheesecake")],
    "103.00",
    [{"label": "VAT", "rate_percent": "5", "amount": "5.15", "source_line": _line(DESERT_ROSE, "VAT")}],
    "108.15", "TOTAL",
)
# The "LLM" keeps skipping the Truffle Fries line, every single time.
DESERT_ROSE_BAD = {**_DESERT_ROSE_FULL, "items": [i for i in _DESERT_ROSE_FULL["items"] if i["name"] != "Truffle Fries"]}

SLICE = """SLICE REPUBLIC
JLT Cluster D, Dubai
Margherita 12in           42.00
Garlic Bread              15.00
Cola x3 @ 6.00            18.00
Subtotal                  75.00
VAT 5%                     3.75
TOTAL AED                 81.75"""

# Read perfectly - but 75.00 + 3.75 = 78.75, not the printed 81.75.
SLICE_JSON = _receipt(
    SLICE, "Slice Republic",
    [_item(SLICE, "Margherita 12in", "42.00", "Margherita"),
     _item(SLICE, "Garlic Bread", "15.00", "Garlic"),
     _item(SLICE, "Cola", "18.00", "Cola", 3, "6.00")],
    "75.00",
    [{"label": "VAT", "rate_percent": "5", "amount": "3.75", "source_line": _line(SLICE, "VAT")}],
    "81.75", "TOTAL",
)

BLUE_BEAN = """THE BLUE  BEAN CAFE
Jumeirah Rd, Dubai
-----------------------------
Flat White      Qty 3   54.OO
Avocado Toast           38.00
Blueberry Muffin        l6.00
Croissant
   (Almond)             14.00
-----------------------------
SUBTOTAL               122.00
Promo WELCOME10        -12.20
VAT 5%                   5.49
TOTAL                  115.29
Card                   115.29"""

BLUE_BEAN_JSON = _receipt(
    BLUE_BEAN, "The Blue Bean Cafe",
    [_item(BLUE_BEAN, "Flat White", "54.00", "Flat White", 3),
     _item(BLUE_BEAN, "Avocado Toast", "38.00", "Avocado"),
     _item(BLUE_BEAN, "Blueberry Muffin", "16.00", "Blueberry"),
     _item(BLUE_BEAN, "Croissant (Almond)", "14.00", "(Almond)")],
    "122.00",
    [{"label": "VAT", "rate_percent": "5", "amount": "5.49", "source_line": _line(BLUE_BEAN, "VAT")}],
    "115.29", "TOTAL",
    discounts=[{"label": "Promo WELCOME10", "amount": "12.20", "source_line": _line(BLUE_BEAN, "Promo")}],
)

SHOPPING_LIST = """Things to buy this weekend:
- milk
- eggs (12)
- bread
Remember to call Mum about Friday dinner!"""

NOT_A_RECEIPT_JSON = {"is_receipt": False, "merchant_name": None, "currency": "AED", "items": [],
                      "subtotal": None, "subtotal_source_line": None, "charges": [], "discounts": [],
                      "total": "0", "total_source_line": ""}

RECEIPTS: dict[str, ReceiptSample] = {s.id: s for s in [
    ReceiptSample("al_noor", "Al Noor Grill - clean receipt", AL_NOOR, [AL_NOOR_JSON],
                  "✅ passes on the first attempt"),
    ReceiptSample("sea_breeze", "Sea Breeze - the AI slips once", SEA_BREEZE, [SEA_BREEZE_SLIP, SEA_BREEZE_JSON],
                  "❌ attempt 1 (subtotal 124 vs 142) → ✅ attempt 2 after feedback"),
    ReceiptSample("desert_rose", "Desert Rose - the AI never gets it", DESERT_ROSE, [DESERT_ROSE_BAD],
                  "❌ every attempt misses a line → friendly failure, no numbers shown"),
    ReceiptSample("slice", "Slice Republic - the restaurant's own mistake", SLICE, [SLICE_JSON],
                  "⚠️ every number is right, but the printed total is off by 3.00"),
    ReceiptSample("blue_bean", "Blue Bean - messy OCR, discount", BLUE_BEAN, [BLUE_BEAN_JSON],
                  "✅ OCR noise (54.OO, l6.00), wrapped name, VAT after discount"),
    ReceiptSample("shopping_list", "Not a receipt (shopping list)", SHOPPING_LIST, [NOT_A_RECEIPT_JSON],
                  "🛑 'That doesn't look like a receipt' - no retries"),
]}


# ============================================================ splits (all on Al Noor Grill)
GROUP = ["Ali", "Sara", "John", "Me"]


def _a(index: int, people: list[str], evidence: str, weights: list[int] | None = None) -> dict:
    weights = weights or [1] * len(people)
    return {"item_index": index, "evidence": evidence,
            "shares": [{"person": p, "weight": w} for p, w in zip(people, weights)]}


def _plan(assignments: list[dict], unresolved: list[dict] | None = None,
          overrides: list[dict] | None = None, policy: str = "proportional") -> dict:
    return {"assignments": assignments, "unresolved": unresolved or [],
            "charges_policy": policy, "payer_overrides": overrides or []}


EASY = ("Ali had the mixed grill. Sara and I shared the shawarma and the fattoush. "
        "Sara and John had one lemonade each. John had the kunafa.")
EASY_PLAN = _plan([
    _a(0, ["Ali"], "Ali had the mixed grill"),
    _a(1, ["Sara", "Me"], "Sara and I shared the shawarma and the fattoush"),
    _a(2, ["Sara", "Me"], "Sara and I shared the shawarma and the fattoush"),
    _a(3, ["Sara", "John"], "Sara and John had one lemonade each"),
    _a(4, ["John"], "John had the kunafa"),
])

MISSING = "Ali had the mixed grill. Sara and I shared the shawarma and the fattoush. John had the kunafa."


def _missing_plan(prompt: str) -> dict:
    base = [_a(0, ["Ali"], "Ali had the mixed grill"),
            _a(1, ["Sara", "Me"], "Sara and I shared the shawarma and the fattoush"),
            _a(2, ["Sara", "Me"], "Sara and I shared the shawarma and the fattoush"),
            _a(4, ["John"], "John had the kunafa")]
    answer = re.search(r"(\w+) had the Mint Lemonade", prompt)
    if answer:  # the user answered the question
        return _plan(base + [_a(3, [answer.group(1)], answer.group(0))])
    return _plan(base, unresolved=[{"item_index": 3, "reason": "The instructions don't say who had it."}])


OMAR = "Ali had the mixed grill and Omar had the kunafa. Everyone split the rest equally."


def _omar_plan(prompt: str) -> dict:
    group = re.search(r"Group: (.*?) \(", prompt).group(1).split(", ")  # type: ignore[union-attr]
    meant = re.search(r"By 'Omar' I meant (\w+)", prompt)
    kunafa_person = meant.group(1) if meant else "Omar"  # the "LLM" happily invents Omar
    return _plan([
        _a(0, ["Ali"], "Ali had the mixed grill"),
        _a(4, [kunafa_person], "Omar had the kunafa"),
        *[_a(i, group, "Everyone split the rest equally") for i in (1, 2, 3)],
    ])


COVER = ("Ali had the mixed grill, Sara had the shawarma, John had the fattoush and the kunafa, "
         "I had both lemonades. I'll cover the service charge.")
COVER_PLAN = _plan([
    _a(0, ["Ali"], "Ali had the mixed grill"),
    _a(1, ["Sara"], "Sara had the shawarma"),
    _a(2, ["John"], "John had the fattoush and the kunafa"),
    _a(3, ["Me"], "I had both lemonades"),
    _a(4, ["John"], "John had the fattoush and the kunafa"),
], overrides=[{"charge_index": 0, "person": "Me"}])

SPLITS: dict[str, SplitSample] = {s.id: s for s in [
    SplitSample("easy", "Clear instructions", "al_noor", GROUP, EASY, [EASY_PLAN],
                "✅ exact split on the first attempt",
                {"Ali": "97.75", "Sara": "47.73", "John": "48.30", "Me": "27.02"}),
    SplitSample("missing", "Nobody mentions the lemonade", "al_noor", GROUP, MISSING, [_missing_plan],
                "❓ asks 'Who had Mint Lemonade ×2?' → one click → exact split"),
    SplitSample("omar", "Someone who isn't in the group", "al_noor", GROUP, OMAR, [_omar_plan],
                "❓ the AI invents 'Omar' twice → asks 'Who is Omar?'"),
    SplitSample("cover", "\"I'll cover the service charge\"", "al_noor", GROUP, COVER, [COVER_PLAN],
                "✅ service charge goes entirely to Me"),
]}


def receipt_json(sample_id: str) -> dict[str, Any]:
    """The validated receipt JSON for a sample (used by split demos/tests)."""
    first = RECEIPTS[sample_id].mock[-1]
    assert isinstance(first, dict)
    return first
