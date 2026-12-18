"""SplitCheck UI.   Run:  streamlit run app/streamlit_app.py"""

from __future__ import annotations

import dataclasses
import json

import pandas as pd
import streamlit as st

from splitcheck.config import Settings
from splitcheck.engine import run_validated
from splitcheck.issues import StepResult
from splitcheck.providers import make_provider
from splitcheck.receipt import ReceiptTask
from splitcheck.samples import RECEIPTS, SPLITS
from splitcheck.split import SplitTask, apply_answer

st.set_page_config(page_title="SplitCheck", page_icon="🧾", layout="wide")
ICON = {"success": "✅", "success_with_warnings": "⚠️", "needs_user_input": "❓", "failed": "❌"}

# ------------------------------------------------------------------ sidebar
base = Settings.from_env()
with st.sidebar:
    st.header("⚙️ Settings")
    max_attempts = st.slider("Max attempts per step", 1, 5, base.max_attempts,
                             help="Total LLM attempts, including the first.")
    st.caption("Validation layers")
    names = {1: "1 · Schema & types", 2: "2 · Grounding", 3: "3 · Arithmetic / completeness", 4: "4 · Plausibility (warnings)"}
    layers = frozenset(n for n, label in names.items() if st.checkbox(label, value=n in base.layers))
    chaos = st.toggle("🌀 Chaos Mode (corrupt attempt 1)", value=base.chaos)
    seed = st.number_input("Chaos seed", value=base.chaos_seed, step=1, disabled=not chaos)
    settings = dataclasses.replace(base, max_attempts=max_attempts, layers=layers, chaos=chaos, chaos_seed=int(seed))
    _, banner = make_provider(settings)
    st.caption(f"Provider: **{'mock' if banner else settings.provider}** · model/deployment `{settings.model}`")

st.title("🧾 SplitCheck")
st.markdown("**The bill splitter that checks the AI's maths.** An LLM's answer is never trusted until it passes validation.")
if banner:
    st.warning(f"{banner} Pick a bundled sample below.", icon="🧪")


# ------------------------------------------------------------------ shared rendering
def ladder(result: StepResult) -> None:
    """Validation ladder: one row per attempt, one column per layer."""
    rows = []
    for a in result.attempts:
        row = {"attempt": a.attempt, "chaos": f"🌀 {a.chaos_applied}" if a.chaos_applied else ""}
        for n in (1, 2, 3, 4):
            found = [i for i in a.issues if i.layer == n]
            layer1_failed = any(i.layer == 1 and i.severity == "error" for i in a.issues)
            if n not in settings.layers:
                row[f"L{n}"] = "off"
            elif n > 1 and layer1_failed:
                row[f"L{n}"] = "skipped"
            elif any(i.severity == "error" for i in found):
                row[f"L{n}"] = "❌"
            else:
                row[f"L{n}"] = "⚠️" if found else "✅"
        rows.append(row)
    if rows:
        st.dataframe(pd.DataFrame(rows), hide_index=True, width="stretch")


def timeline(result: StepResult) -> None:
    for a in result.attempts:
        title = f"Attempt {a.attempt}: {'passed ✅' if a.passed else 'failed ❌'}" + (" 🌀" if a.chaos_applied else "")
        with st.expander(title, expanded=not a.passed):
            if a.chaos_applied:
                st.info(f"Chaos Mode corrupted this answer on purpose: **{a.chaos_applied}**")
            if a.feedback_sent:
                st.markdown("**Feedback sent to the LLM for this attempt:**")
                st.code("\n".join(f"- {f}" for f in a.feedback_sent), language="text")
            for i in a.issues:
                (st.error if i.severity == "error" else st.warning)(f"L{i.layer} · {i.code} · {i.message}")
            st.json(a.raw_output or {}, expanded=False)


def status_card(result: StepResult) -> None:
    if result.status == "failed" and result.failure:
        f = result.failure
        st.error(f"### {f.title}\n{f.what_went_wrong}\n\n**What you can do:**\n"
                 + "\n".join(f"- {t}" for t in f.what_you_can_do) + f"\n\nReference: `{result.request_id}`")
    elif result.status == "success":
        st.success(result.user_message, icon="✅")
    else:
        st.warning(result.user_message, icon=ICON[result.status])
    for w in result.warnings:
        if w.message != result.user_message:
            st.warning(w.message, icon="⚠️")
    st.caption(f"{result.attempts_used}/{result.max_attempts} attempts used")


# ------------------------------------------------------------------ step 1
st.header("Step 1 · Read the receipt")
col_in, col_out = st.columns([1, 1.3])
with col_in:
    options = {"(paste my own)": None} | {s.title: s for s in RECEIPTS.values()}
    choice = st.selectbox("Sample receipt", list(options), index=1)
    sample = options[choice]
    if sample:
        st.caption(f"Expect: {sample.what_to_expect}")
    text = st.text_area("Receipt text", value=sample.text if sample else "", height=320, key=f"text-{choice}")
    if st.button("Read receipt", type="primary"):
        script = next((s.mock for s in RECEIPTS.values() if s.text.strip() == text.strip()), None)
        provider, _ = make_provider(settings, script)
        st.session_state.receipt_result = run_validated(ReceiptTask(text, settings.currency), provider, settings)
        st.session_state.pop("split_result", None)

result: StepResult | None = st.session_state.get("receipt_result")
with col_out:
    if result:
        status_card(result)
        ladder(result)
        if result.data:
            r = result.data["receipt"]
            st.dataframe(pd.DataFrame(r["items"])[["name", "quantity", "unit_price", "line_total"]],
                         hide_index=True, width="stretch")
            st.markdown("**Maths panel** (computed by code, never by the LLM)")
            for c in result.data["math_checks"]:
                st.markdown(f"{'✅' if c['ok'] else '❌'} {c['label']}")
        st.markdown("**Attempt timeline**")
        timeline(result)

# ------------------------------------------------------------------ step 2
receipt_ok = result is not None and result.data is not None
st.header("Step 2 · Who had what?")
if not receipt_ok:
    st.info("Read a receipt successfully first.")
    st.stop()

receipt = result.data["receipt"]  # type: ignore[union-attr]
if banner and (receipt.get("merchant_name") or "").lower() != "al noor grill":
    st.info("In mock mode the split samples are scripted for **Al Noor Grill** - read that receipt first.")
c1, c2 = st.columns([1, 1.3])
with c1:
    split_opts = {"(write my own)": None} | {s.title: s for s in SPLITS.values()}
    sc = st.selectbox("Sample instructions (written for Al Noor Grill)", list(split_opts), index=1)
    ss = split_opts[sc]
    if ss:
        st.caption(f"Expect: {ss.what_to_expect}")
    people_text = st.text_input("People (comma separated)", value=", ".join(ss.people) if ss else "Ali, Sara, John, Me",
                                key=f"people-{sc}")
    instructions = st.text_area("Instructions", value=ss.instructions if ss else "", height=120, key=f"instr-{sc}")


def run_split(people: list[str], instr: str) -> None:
    script = next((s.mock for s in SPLITS.values() if instr.startswith(s.instructions)), None)
    provider, _ = make_provider(settings, script)
    st.session_state.split_inputs = (people, instr)
    st.session_state.split_result = run_validated(
        SplitTask(receipt, people, instr, settings.payer_name), provider, settings)


with c1:
    if st.button("Split the bill", type="primary"):
        run_split([p.strip() for p in people_text.split(",") if p.strip()], instructions)

split: StepResult | None = st.session_state.get("split_result")
with c2:
    if split:
        status_card(split)
        ladder(split)
        for qi, q in enumerate(split.questions):  # deterministic questions, one button per answer
            st.markdown(f"**❓ {q.text}**")
            cols = st.columns(len(q.options))
            for col, option in zip(cols, q.options):
                if col.button(option, key=f"q{qi}-{option}"):
                    people, instr = st.session_state.split_inputs
                    run_split(*apply_answer(q, option, people, instr))
                    st.rerun()
        if split.data and "breakdown" in split.data:
            breakdown = split.data["breakdown"]
            cards = st.columns(len(breakdown))
            for card, b in zip(cards, breakdown):
                card.metric(b["person"], f"{receipt['currency']} {b['total']}")
                card.caption("\n".join(f"{i['item']} ({i['share']})" for i in b["items"]) or "no items")
            st.bar_chart(pd.DataFrame({"person": [b["person"] for b in breakdown],
                                       "total": [float(b["total"]) for b in breakdown]}).set_index("person"))
            st.markdown("**WhatsApp text** (use the copy icon)")
            st.code(split.data["whatsapp"], language="text")
        st.markdown("**Attempt timeline**")
        timeline(split)
        with st.expander("Full StepResult JSON"):
            st.code(json.dumps(split.model_dump(), indent=2, default=str), language="json")
