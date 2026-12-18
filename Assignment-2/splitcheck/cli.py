"""Command line interface.

    splitcheck demo                                   # scripted, fully offline
    splitcheck read receipt.txt [--chaos] [--json]
    splitcheck split receipt.txt --people "Ali,Sara,John,Me" --instructions "..."
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import sys
from pathlib import Path

from .config import Settings, parse_layers
from .engine import run_validated
from .issues import StepResult
from .llm import MockProvider
from .providers import make_provider
from .receipt import ReceiptTask
from .samples import RECEIPTS, SPLITS, receipt_json
from .split import SplitTask, apply_answer

ICON = {"success": "✅", "success_with_warnings": "⚠️ ", "needs_user_input": "❓", "failed": "❌"}


# ------------------------------------------------------------------ printing
def show(result: StepResult) -> None:
    for a in result.attempts:
        chaos = f"  🌀 chaos: {a.chaos_applied}" if a.chaos_applied else ""
        print(f"  attempt {a.attempt}: {'passed' if a.passed else 'FAILED'}{chaos}")
        if a.feedback_sent:
            print("    feedback sent to the LLM:")
            for f in a.feedback_sent:
                print(f"      → {f}")
        for i in a.issues:
            mark = "❌" if i.severity == "error" else "⚠️ "
            print(f"    {mark} L{i.layer} {i.code}: {i.message}")
    print(f"{ICON[result.status]} {result.status.upper()} "
          f"({result.attempts_used}/{result.max_attempts} attempts) - {result.user_message}")
    if result.failure:
        f = result.failure
        print(f"   {f.what_went_wrong}")
        for tip in f.what_you_can_do:
            print(f"   • {tip}")
        print(f"   Reference: {result.request_id}")
    for w in result.warnings:
        print(f"   ⚠️  {w.message}")
    if result.data and "math_checks" in result.data:
        for c in result.data["math_checks"]:
            print(f"   {'✅' if c['ok'] else '❌'} {c['label']}")
    for q in result.questions:
        print(f"   ❓ {q.text}  options: {', '.join(q.options)}")
    if result.data and "whatsapp" in result.data:
        print("\n" + result.data["whatsapp"])


def save_run(result: StepResult) -> None:
    runs = Path("runs")
    runs.mkdir(exist_ok=True)
    (runs / f"{result.step}-{result.request_id}.json").write_text(result.model_dump_json(indent=2))


# ------------------------------------------------------------------ commands
def cmd_read(args: argparse.Namespace, settings: Settings) -> StepResult:
    text = Path(args.receipt).read_text()
    # In mock mode, a bundled sample file gets its scripted answers.
    script = next((s.mock for s in RECEIPTS.values() if s.text.strip() == text.strip()), None)
    provider, banner = make_provider(settings, script)
    if banner:
        print(f"[{banner}]")
    return run_validated(ReceiptTask(text, settings.currency), provider, settings)


def cmd_split(args: argparse.Namespace, settings: Settings) -> StepResult:
    step1 = cmd_read(args, settings)
    if step1.status not in ("success", "success_with_warnings") or step1.data is None:
        return step1
    script = next((s.mock for s in SPLITS.values() if s.instructions == args.instructions), None)
    provider, _ = make_provider(settings, script)
    people = [p.strip() for p in args.people.split(",")]
    task = SplitTask(step1.data["receipt"], people, args.instructions, settings.payer_name)
    return run_validated(task, provider, settings)


def cmd_demo(settings: Settings) -> None:
    """Every outcome, offline, with the scripted mock LLM."""
    print("=" * 70 + "\nSTEP 1 - READ THE RECEIPT\n" + "=" * 70)
    for s in RECEIPTS.values():
        print(f"\n▶ {s.title}   (expect: {s.what_to_expect})")
        show(run_validated(ReceiptTask(s.text), MockProvider(s.mock), settings))

    # Seed 2 makes chaos drop an item - the classic "the AI skipped a line" error.
    print("\n▶ Chaos Mode on the clean receipt (seed 2 → drop an item)")
    chaos = dataclasses.replace(settings, chaos=True, chaos_seed=2)
    show(run_validated(ReceiptTask(RECEIPTS["al_noor"].text), MockProvider(RECEIPTS["al_noor"].mock), chaos))

    print("\n▶ Chaos Mode with MAX_ATTEMPTS=1 → no second chance → friendly failure")
    one = dataclasses.replace(chaos, max_attempts=1)
    show(run_validated(ReceiptTask(RECEIPTS["al_noor"].text), MockProvider(RECEIPTS["al_noor"].mock), one))

    print("\n▶ Chaos Mode with Layers 2+3 OFF → the corrupted numbers reach the user")
    blind = dataclasses.replace(chaos, layers=frozenset({1, 4}))
    show(run_validated(ReceiptTask(RECEIPTS["al_noor"].text), MockProvider(RECEIPTS["al_noor"].mock), blind))

    print("\n" + "=" * 70 + "\nSTEP 2 - WHO HAD WHAT\n" + "=" * 70)
    for s in SPLITS.values():
        print(f"\n▶ {s.title}   (expect: {s.what_to_expect})\n  \"{s.instructions}\"")
        provider = MockProvider(s.mock)
        task = SplitTask(receipt_json(s.receipt_id), s.people, s.instructions, settings.payer_name)
        result = run_validated(task, provider, settings)
        show(result)
        if result.questions:  # simulate the user clicking the first sensible answer
            q = result.questions[0]
            answer = q.options[1]
            print(f"\n  👆 user answers '{q.text}' with: {answer}")
            people, instructions = apply_answer(q, answer, s.people, s.instructions)
            task = SplitTask(receipt_json(s.receipt_id), people, instructions, settings.payer_name)
            show(run_validated(task, provider, settings))


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="splitcheck", description="Bill splitter that checks the AI's maths.")
    sub = parser.add_subparsers(dest="command", required=True)

    def common(p: argparse.ArgumentParser) -> None:
        p.add_argument("--max-attempts", type=int, help="total attempts per LLM step (1-5)")
        p.add_argument("--layers", help="validation layers to run, e.g. 1,2,3")
        p.add_argument("--chaos", action="store_true", help="corrupt the first LLM answer on purpose")
        p.add_argument("--seed", type=int, help="chaos seed")
        p.add_argument("--json", action="store_true", help="print the full StepResult JSON")

    p_read = sub.add_parser("read", help="extract and validate a receipt")
    p_read.add_argument("receipt")
    common(p_read)
    p_split = sub.add_parser("split", help="read a receipt and split it")
    p_split.add_argument("receipt")
    p_split.add_argument("--people", required=True, help='e.g. "Ali,Sara,John,Me"')
    p_split.add_argument("--instructions", required=True)
    common(p_split)
    p_demo = sub.add_parser("demo", help="scripted offline demo of every outcome")
    common(p_demo)

    args = parser.parse_args(argv)
    settings = Settings.from_env()
    overrides = {}
    if args.max_attempts:
        overrides["max_attempts"] = args.max_attempts
    if args.layers is not None:
        overrides["layers"] = parse_layers(args.layers)
    if args.chaos:
        overrides["chaos"] = True
    if args.seed is not None:
        overrides["chaos_seed"] = args.seed
    settings = dataclasses.replace(settings, **overrides)

    if args.command == "demo":
        cmd_demo(settings)
        return
    result = cmd_read(args, settings) if args.command == "read" else cmd_split(args, settings)
    save_run(result)
    if args.json:
        print(json.dumps(result.model_dump(), indent=2, default=str))
    else:
        show(result)
    sys.exit(0 if result.status != "failed" else 1)


if __name__ == "__main__":
    main()
