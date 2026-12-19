# 🧾 SplitCheck — the bill splitter that checks the AI's maths

Paste a restaurant receipt, say in plain English who had what, and get an exact
split for each person plus a message to paste into WhatsApp. An LLM reads the
receipt and understands the instructions, but **its answer is never trusted until
it passes validation**. When validation fails, the LLM is asked again and told
exactly what was wrong. If every attempt fails, you get a clear, friendly message,
never unverified numbers.

> This is a simplified build of `SplitCheck_Build_Prompt.md`. It keeps every core
> concept in that spec, with fewer files and dependencies so it is easy to follow
> and to explain. What was left out is listed at the end.

## Demo video
▶️ Watch the demo: https://youtu.be/oP67aNHkcws

## Assignment checklist

| Requirement | Where |
|---|---|
| An LLM is called to extract information | `splitcheck/llm.py` (`AnthropicProvider`) |
| It returns a **structured response** (JSON matching a schema) | Pydantic models in `receipt.py` / `split.py`, sent as a JSON schema through Claude's structured outputs (`output_config.format`) |
| The response is **validated** (types + deeper checks) | 4 layers per step: `receipt.py`, `split.py` |
| On failure the LLM is **retried with the errors as feedback**, up to a **configurable** number of attempts (default 2) | `engine.py` → `run_validated`, `MAX_ATTEMPTS` |
| If all attempts fail, a **clear, friendly failure message** | `on_exhausted` in each task; `data` is always `null` on failure |

## Quick start

```bash
cd Assignment-2
uv venv --python 3.12 .venv && source .venv/bin/activate
uv pip install -e ".[dev]"          # or: python -m venv .venv && pip install -e ".[dev]"
cp .env.example .env                # optional: add ANTHROPIC_API_KEY for real Claude calls

splitcheck demo                     # every outcome, fully offline (mock LLM)
streamlit run app/streamlit_app.py  # the UI
pytest                              # 39 tests, no API key needed
```

**Using Claude on Microsoft Foundry.** Put these lines in `.env` (git ignores it):

```bash
LLM_PROVIDER=foundry
LLM_MODEL=claude-opus-5-5             # your Foundry deployment name
FOUNDRY_CLAUDE_ENDPOINT=https://<resource>.openai.azure.com/anthropic
FOUNDRY_CLAUDE_API_KEY=...
```

The same `AnthropicProvider` then uses the SDK's `AnthropicFoundry` client. Everything else, including structured outputs, validation and retries, stays the same.

Without an API key the app runs in **mock mode** and shows a banner saying so; it
doesn't crash. In that mode the LLM's answers are scripted, so only the bundled
samples work. With a key, any receipt works (default model `claude-haiku-5-5`; a small
model makes more mistakes, which gives the validators more to catch).

CLI examples:

```bash
splitcheck read samples/receipts/sea_breeze.txt           # fail → retry → pass
splitcheck read samples/receipts/al_noor.txt --chaos --seed 2
splitcheck read samples/receipts/al_noor.txt --chaos --seed 2 --max-attempts 1
splitcheck read samples/receipts/al_noor.txt --chaos --seed 2 --layers 1,4   # validators off!
splitcheck read samples/receipts/slice.txt --json         # full StepResult envelope
splitcheck split samples/receipts/al_noor.txt --people "Ali,Sara,John,Me" \
  --instructions "Ali had the mixed grill. Sara and I shared the shawarma and the fattoush. Sara and John had one lemonade each. John had the kunafa."
```

## How it works

```mermaid
flowchart LR
    R[Receipt text] --> L1[LLM: extract JSON]
    L1 --> V1{4 validation layers}
    V1 -- errors --> F1[feedback: exact numbers + gap] --> L1
    V1 -- ok --> VR[Validated receipt]
    V1 -- out of attempts --> X1[Friendly failure<br/>or 'restaurant's mistake']
    VR --> L2[LLM: split plan JSON]
    I[Who had what<br/>plain English] --> L2
    L2 --> V2{4 validation layers}
    V2 -- errors --> F2[feedback] --> L2
    V2 -- unclear --> Q[Ask the user<br/>one-click answers] --> L2
    V2 -- ok --> S[Settlement in code<br/>Decimal + largest remainder]
    S --> O[Per-person totals + WhatsApp text]
```

### Files (read them in this order)

| File | What it does |
|---|---|
| `splitcheck/engine.py` | **The generic retry loop**, written once and used by both steps |
| `splitcheck/issues.py` | `ValidationIssue` (error vs warning) and the `StepResult` envelope |
| `splitcheck/receipt.py` | Step 1: schema, prompt, the 4 validation layers, source-mistake logic |
| `splitcheck/split.py` | Step 2: schema, prompt, the 4 validation layers, questions for the user |
| `splitcheck/settle.py` | Exact money split: fractions, then largest-remainder rounding |
| `splitcheck/llm.py` | `AnthropicProvider` (structured outputs) and `MockProvider` (scripted) |
| `splitcheck/chaos.py` | Chaos Mode: deliberately corrupts the first answer |
| `splitcheck/money.py`, `fuzzy.py` | Decimal helpers, OCR-tolerant number finding, fuzzy line matching |
| `splitcheck/samples.py` | Fictional receipts, split cases and the mock LLM's scripted answers |
| `splitcheck/cli.py`, `app/streamlit_app.py` | CLI and UI |

### The engine in 15 lines (`engine.py`)

```python
for n in range(1, settings.max_attempts + 1):
    raw = provider.generate(system, task.build_prompt(feedback, previous), schema)
    if settings.chaos and n == 1:
        raw, label = task.corrupt(raw, rng)          # demo only, labelled in the log
    if (early := task.early_exit(raw)):              # e.g. "not a receipt": an answer, not an error
        return early
    issues = task.validate(raw, settings.layers)
    errors = [i for i in issues if i.severity == "error"]
    if not errors:                                   # warnings never cause a retry
        return task.on_success(raw, warnings)
    feedback, previous = errors, raw                 # the errors go into the next prompt
return task.on_exhausted(attempts)                   # failed / source mistake / ask the user
```

Network and rate-limit failures are retried separately by the Anthropic SDK
(`API_RETRIES`). They don't use up validation attempts. If the API stays down, the
step fails with `LLM_UNAVAILABLE` and says so.

### The validation layers

| Layer | Step 1: receipt | Step 2: split | Severity |
|---|---|---|---|
| 1 Schema & types | parses; amounts are numbers, ≥ 0, ≤ 2 decimals; quantity ≥ 1; known currency | parses; weights ≥ 1 | error |
| 2 Grounding | every number is on the **printed** line it quotes; item names match; currency matches; **no priced line skipped** (`MISSED_LINE`) | every person is in the group; every item exists; evidence is a real quote from the instructions | error |
| 3 Arithmetic / completeness | qty × price = line total; Σ items = subtotal; rate × base = VAT/service (several bases tried); subtotal + charges − discounts = total | every item assigned exactly once (or marked unresolved); settlement sums exactly | error |
| 4 Plausibility / fairness | odd tax rate, service > 20 %, duplicate lines, price outliers | someone pays 0; one person pays > 70 % | **warning** |

## Concepts

**Errors vs warnings.** An *error* means the AI's output is wrong, so the app retries.
A *warning* means the output is right but worth a look (for example, 7 % VAT in the
UAE). The app reports it and **does not retry**, because retrying can't fix
something that isn't broken.

**AI mistake vs source mistake.** `slice.txt` prints `75.00 + VAT 3.75 = 81.75`, but
the correct total is 78.75. Every number was read correctly: Layers 1 and 2 pass,
and only the arithmetic fails, the same way on every attempt. That is the
restaurant's error, not the AI's, so the app says *"We read every number correctly,
but the receipt's own total doesn't match its items (AED 3.00 difference)…"* and
splits the **printed** total. It doesn't keep retrying or blame the model.

**Why the LLM never does the maths.** LLMs are bad at arithmetic. The prompt tells the
model to copy numbers *exactly as printed* and to use `null` for anything not printed.
All calculation is done in code with `Decimal`/`Fraction`. The split uses the
largest-remainder method, so the shares always add up to the total exactly
(AED 10.00 / 3 → 3.34 + 3.33 + 3.33). A randomised test checks this on 300 random
bills.

**Grounding catches "confident" mistakes.** A swapped digit (`85.00` → `58.00`) still
looks like a valid number, so a schema can't catch it. Layer 2 compares it with the
*printed* receipt line, which has no `58.00`. OCR noise (`54.OO`, `l6.00`,
`1,250.00` vs `1250.00`) is tolerated. Different digits are not.

**The model may say "I don't know".** In the split step, an item nobody mentions goes
into `unresolved` instead of being guessed. The app then asks a question built from a
fixed template, never written by the LLM: *"Who had 'Mint Lemonade ×2' (AED 36.00)?"*,
with one button per person.

**Prompt injection.** The receipt and instructions are wrapped in tags and treated as
untrusted data. Even if text tricks the model, the grounding and arithmetic checks
still apply to its answer.

### Adding a new task to the engine

Write a schema, a prompt and validators. The loop, retries, chaos and envelope come for free:

```python
class Emails(BaseModel):
    emails: list[str]

class EmailTask(LLMTask):
    step, output_model = "emails", Emails
    system_prompt = "Extract every email address exactly as written."
    def __init__(self, text): self.text = text
    def input_text(self): return self.text
    def build_prompt(self, feedback, previous): return self.text + retry_prompt(previous, feedback)
    def validate(self, raw, layers):
        found = Emails.model_validate(raw).emails
        return [ValidationIssue(layer=2, field="emails", severity="error", code="NOT_IN_TEXT",
                                message=f"{e} is not in the text") for e in found if e not in self.text]
    def on_success(self, raw, warnings): return Outcome("success", data=raw)
    def on_exhausted(self, attempts): return Outcome("failed", failure=Failure(...))
```

(`step` is typed as `"receipt" | "split"` in `StepResult`; add the new name there too.)

## 5-minute demo script (UI)

1. **Al Noor Grill** → ✅ on the first try. Walk through the maths panel.
2. Turn on **Chaos Mode** with seed **2** → attempt 1 is missing the Mixed Grill (❌ L2 `MISSED_LINE`, ❌ L3 items ≠ subtotal). Attempt 2 passes ✅. Open the timeline to show the exact feedback sent to the LLM.
3. Keep chaos on and **untick Layers 2 and 3** → the corrupted numbers (4 items, a total that doesn't add up) reach the user, flagged "NOT fully verified". Tick them again. *"This is why each layer exists."*
4. **Slice Republic** → ⚠️ *"The receipt itself doesn't add up."*
5. Set max attempts to **1** with chaos on → the friendly failure message, with no numbers shown.
6. Back to Al Noor → Step 2 → **"Nobody mentions the lemonade"** → *"Who had the Mint Lemonade?"* → one click → an exact split and the WhatsApp text.
7. **"Someone who isn't in the group"** → the AI invents Omar on both attempts → *"Who is 'Omar'?"*
8. **Challenge mode** (needs an API key): the grader pastes their own receipt or writes tricky instructions.

## Configuration (`.env`)

| Setting | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` | `anthropic` | `anthropic`, `foundry` or `mock` |
| `LLM_MODEL` | `claude-haiku-5-5` | Claude model (the deployment name on Foundry) |
| `FOUNDRY_CLAUDE_ENDPOINT` / `FOUNDRY_CLAUDE_API_KEY` | – | Foundry endpoint (ends in `/anthropic`) and key |
| `MAX_ATTEMPTS` | `2` | attempts per step, **including the first** (1–5) |
| `ENABLED_LAYERS` | `1,2,3,4` | which validation layers run |
| `CHAOS_MODE` / `CHAOS_SEED` | `false` / `42` | corrupt attempt 1, reproducibly |
| `DEFAULT_CURRENCY` | `AED` | used when the receipt prints no currency |
| `PAYER_NAME` | `Me` | what "I"/"me" means |
| `LLM_TIMEOUT_SECONDS`, `API_RETRIES`, `MAX_INPUT_CHARS` | `60`, `2`, `10000` | |

The CLI flags and the UI sidebar override `MAX_ATTEMPTS`, `ENABLED_LAYERS` and the chaos settings.

## Simplifications vs the full spec

To keep the project small and easy to explain, this build:

- uses `argparse` and the standard library's `difflib` instead of Typer/Rich/rapidfuzz, and a 10-line `.env` reader instead of `pydantic-settings`
- supports Claude (Anthropic API or Microsoft Foundry) and mock providers only (no OpenAI/GPT), and sends no `temperature` (current Claude models reject non-default sampling values)
- has 6 sample receipts and 4 split cases instead of about 20 and 15
- leaves out these features from the spec: the `eval`/ablation command (the demo shows the ablation idea live), the editable items table, date and confidence fields, photo upload and the FastAPI endpoint

Every core requirement and concept from the spec is implemented and tested.
