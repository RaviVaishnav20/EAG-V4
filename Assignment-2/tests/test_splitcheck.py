"""All tests run offline with the MockProvider (no API key needed)."""

from __future__ import annotations

import copy
import random
from decimal import Decimal

import pytest

from splitcheck.chaos import RECEIPT_CORRUPTIONS, SPLIT_CORRUPTIONS, corrupt_receipt, corrupt_split
from splitcheck.config import Settings
from splitcheck.engine import run_validated
from splitcheck.issues import StepResult
from splitcheck.llm import MockProvider, strict_json_schema
from splitcheck.money import numbers_in
from splitcheck.receipt import Receipt, ReceiptTask, check_arithmetic, check_grounding
from splitcheck.samples import AL_NOOR, AL_NOOR_JSON, BLUE_BEAN, BLUE_BEAN_JSON, RECEIPTS, SPLITS, receipt_json
from splitcheck.settle import settle
from splitcheck.split import SplitTask, apply_answer

S = Settings(provider="mock")


def receipt_run(sample_id: str, settings: Settings = S, responses=None):
    s = RECEIPTS[sample_id]
    provider = MockProvider(responses if responses is not None else s.mock)
    return run_validated(ReceiptTask(s.text), provider, settings), provider


# ------------------------------------------------------------------ money / OCR
@pytest.mark.parametrize("line, value", [
    ("Item   12.5", "12.50"), ("Item 12.50", "12.5"), ("Big 1,250.00", "1250.00"),
    ("Flat White Qty 3 54.OO", "54.00"), ("Muffin  l6.00", "16.00"),
])
def test_numbers_in_tolerates_formatting_and_ocr(line, value):
    assert Decimal(value) in numbers_in(line)


def test_numbers_in_rejects_different_digits():
    assert Decimal("58.00") not in numbers_in("Mixed Grill 85.00")


# ------------------------------------------------------------------ receipt validators
def test_clean_receipts_pass_all_layers():
    for text, raw in [(AL_NOOR, AL_NOOR_JSON), (BLUE_BEAN, BLUE_BEAN_JSON)]:
        assert ReceiptTask(text).validate(raw, frozenset({1, 2, 3})) == []


def test_grounding_catches_number_not_on_line():
    bad = copy.deepcopy(AL_NOOR_JSON)
    bad["items"][0]["line_total"] = "58.00"
    codes = {i.code for i in check_grounding(Receipt.model_validate(bad), AL_NOOR)}
    assert "NUMBER_NOT_ON_LINE" in codes


def test_arithmetic_names_the_gap():
    bad = {**AL_NOOR_JSON, "subtotal": "129.00"}
    msgs = [i.llm_hint for i in check_arithmetic(Receipt.model_validate(bad))]
    assert any("Items sum to 192.00 but subtotal is 129.00 (difference 63.00)" in m for m in msgs)


def test_layer1_catches_bad_types():
    bad = copy.deepcopy(AL_NOOR_JSON)
    bad["items"][0]["quantity"] = 0
    bad["currency"] = "XYZ"
    codes = {i.code for i in ReceiptTask(AL_NOOR).validate(bad, frozenset({1}))}
    assert {"BAD_QUANTITY", "UNKNOWN_CURRENCY"} <= codes


# ------------------------------------------------------------------ engine
def test_success_first_attempt():
    result, _ = receipt_run("al_noor")
    assert result.status == "success" and result.attempts_used == 1


def test_fail_then_fix_and_feedback_reaches_llm():
    result, provider = receipt_run("sea_breeze")
    assert result.status == "success" and result.attempts_used == 2
    assert "Items sum to 142.00 but subtotal is 124.00" in provider.calls[1]  # the retry prompt
    assert "Items sum to" not in provider.calls[0]


@pytest.mark.parametrize("max_attempts", [1, 2, 3])
def test_exhausted_attempts_give_friendly_failure(max_attempts):
    result, provider = receipt_run("desert_rose", Settings(provider="mock", max_attempts=max_attempts))
    assert result.status == "failed"
    assert result.data is None  # never show unverified numbers
    assert result.attempts_used == max_attempts == len(provider.calls)
    assert result.failure and result.failure.title == "We couldn't read this receipt reliably."


def test_warnings_never_trigger_a_retry():
    raw = copy.deepcopy(AL_NOOR_JSON)
    text = AL_NOOR.replace("VAT 5%", "VAT 7%")  # unusual rate for AED -> warning only
    raw["charges"][1]["rate_percent"] = "7"
    raw["charges"][1]["source_line"] = raw["charges"][1]["source_line"].replace("5%", "7%")
    # 7% of 192 = 13.44, so make the receipt consistent with that
    text = text.replace("9.60", "13.44").replace("220.80", "224.64")
    raw["charges"][1]["amount"] = "13.44"
    raw["charges"][1]["source_line"] = raw["charges"][1]["source_line"].replace("9.60", "13.44")
    raw["total"], raw["total_source_line"] = "224.64", raw["total_source_line"].replace("220.80", "224.64")
    provider = MockProvider([raw])
    result = run_validated(ReceiptTask(text), provider, S)
    assert result.status == "success_with_warnings"
    assert result.attempts_used == 1 and [w.code for w in result.warnings] == ["UNUSUAL_TAX_RATE"]


def test_api_errors_do_not_use_validation_attempts():
    provider = MockProvider(fail_with="network down")
    result = run_validated(ReceiptTask(AL_NOOR), provider, S)
    assert result.status == "failed" and result.failure.reason_code == "LLM_UNAVAILABLE"
    assert result.attempts_used == 0


@pytest.mark.parametrize("text, code", [("   ", "EMPTY_INPUT"), ("x" * 20_000, "INPUT_TOO_LONG")])
def test_input_guards_run_before_any_llm_call(text, code):
    provider = MockProvider([AL_NOOR_JSON])
    result = run_validated(ReceiptTask(text), provider, S)
    assert result.failure.reason_code == code and provider.calls == []


def test_source_mistake_is_not_blamed_on_the_ai():
    result, _ = receipt_run("slice")
    assert result.status == "success_with_warnings"
    assert result.warnings[0].code == "RECEIPT_DOESNT_ADD_UP"
    assert "AED 3.00 difference" in result.user_message


def test_not_a_receipt_exits_without_retry():
    result, provider = receipt_run("shopping_list")
    assert result.failure.reason_code == "NOT_A_RECEIPT" and len(provider.calls) == 1


# ------------------------------------------------------------------ split
def split_run(sample_id: str, people=None, instructions=None, settings: Settings = S):
    s = SPLITS[sample_id]
    task = SplitTask(receipt_json(s.receipt_id), people or s.people, instructions or s.instructions)
    return run_validated(task, MockProvider(s.mock), settings)


def test_easy_split_matches_expected_totals():
    result = split_run("easy")
    assert result.status == "success"
    totals = {b["person"]: b["total"] for b in result.data["breakdown"]}
    assert totals == SPLITS["easy"].expected_totals


def test_unresolved_item_asks_the_user():
    result = split_run("missing")
    assert result.status == "needs_user_input"
    q = result.questions[0]
    assert q.text == "Who had 'Mint Lemonade ×2' (AED 36.00)?"
    people, instructions = apply_answer(q, "John", SPLITS["missing"].people, SPLITS["missing"].instructions)
    again = split_run("missing", people, instructions)
    assert again.status == "success"


def test_invented_person_is_caught_then_asked_about():
    result = split_run("omar")
    assert result.status == "needs_user_input" and result.attempts_used == 2
    assert result.questions[0].text == "Who is 'Omar'? They aren't in the group."


def test_payer_override_charges_service_to_me():
    result = split_run("cover")
    me = next(b for b in result.data["breakdown"] if b["person"] == "Me")
    assert me["total"] == "57.00"  # 36.00 lemonades + 1.80 VAT share + 19.20 service


def test_rounding_property_sum_is_always_exact():
    """Random receipts and splits: sum of shares == printed total, to the fil."""
    rng = random.Random(0)
    for _ in range(300):
        people = ["A", "B", "C", "D", "E"][: rng.randint(1, 5)]
        items = [{"name": f"i{k}", "quantity": 1, "line_total": f"{rng.randint(1, 9999) / 100:.2f}"}
                 for k in range(rng.randint(1, 6))]
        receipt = {"currency": "AED", "items": items, "discounts": [],
                   "charges": [{"amount": f"{rng.randint(0, 999) / 100:.2f}"}],
                   "total": f"{rng.randint(1, 99999) / 100:.2f}"}
        plan = {"charges_policy": rng.choice(["proportional", "equal"]), "payer_overrides": [],
                "assignments": [{"item_index": k, "shares": [{"person": p, "weight": rng.randint(1, 3)}
                                                             for p in rng.sample(people, rng.randint(1, len(people)))]}
                                for k in range(len(items))]}
        shares = settle(receipt, plan, people, "A")
        assert sum(s.total for s in shares) == Decimal(receipt["total"])


# ------------------------------------------------------------------ chaos
@pytest.mark.parametrize("kind", RECEIPT_CORRUPTIONS)
def test_every_receipt_corruption_is_caught(kind):
    for sample, raw in [(AL_NOOR, AL_NOOR_JSON), (BLUE_BEAN, BLUE_BEAN_JSON)]:
        for seed in range(5):
            bad, label = corrupt_receipt(raw, random.Random(seed), kind)
            errors = [i for i in ReceiptTask(sample).validate(bad, frozenset({1, 2, 3, 4})) if i.severity == "error"]
            assert errors, f"{label} (seed {seed}) slipped through"


@pytest.mark.parametrize("kind", SPLIT_CORRUPTIONS)
def test_every_split_corruption_is_caught(kind):
    good = SPLITS["easy"].mock[0]
    task = SplitTask(receipt_json("al_noor"), SPLITS["easy"].people, SPLITS["easy"].instructions)
    for seed in range(5):
        bad, _ = corrupt_split(good, random.Random(seed), kind)
        assert any(i.severity == "error" for i in task.validate(bad, frozenset({1, 2, 3, 4})))


def test_chaos_mode_then_retry_recovers():
    result, _ = receipt_run("al_noor", Settings(provider="mock", chaos=True, chaos_seed=2))
    assert result.attempts[0].chaos_applied and not result.attempts[0].passed
    assert result.status == "success" and result.attempts_used == 2


# ------------------------------------------------------------------ envelope
def test_every_step_result_round_trips_through_its_schema():
    results = [receipt_run(sid)[0] for sid in RECEIPTS] + [split_run(sid) for sid in SPLITS]
    for r in results:
        StepResult.model_validate_json(r.model_dump_json())
        if r.status == "failed":
            assert r.data is None


def test_llm_schema_is_strict():
    schema = strict_json_schema(Receipt)
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == set(schema["properties"])


def test_out_of_range_llm_indices_never_crash():
    """Regression: a plan for a 5-item receipt run against a 3-item receipt."""
    s = SPLITS["missing"]
    task = SplitTask(receipt_json("sea_breeze"), s.people, s.instructions)
    result = run_validated(task, MockProvider(s.mock), S)
    assert result.status in ("failed", "needs_user_input")
    assert all(q.item_index is None or q.item_index < 3 for q in result.questions)
