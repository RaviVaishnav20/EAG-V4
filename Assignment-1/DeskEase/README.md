# DeskEase – Desk Stretch & Water Reminders

Gentle, office-safe movement breaks with animated guides, plus eye breaks and water reminders.

## Demo video
▶️ Watch the demo: https://youtu.be/T9GR2_Mjyzs

## Install (load unpacked)
1. Unzip `DeskEase.zip` – you'll get a `DeskEase` folder.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the `DeskEase` folder (the one containing `manifest.json`).
5. Pin the leaf icon from the puzzle-piece menu so it's easy to reach.

A welcome page with the full moves library opens automatically.

## Try it right away
- Click the toolbar icon → **Take a break now** (open a normal website first, e.g. google.com – Chrome doesn't allow extensions to draw on the New Tab page, so there it opens a small break window instead).
- Or open the **Moves library** and press **Try it now** on any move.

## Features
- **13 animated moves** at three comfort levels: *Invisible* (under-desk), *Subtle* (seated) and *Free* (standing/walking).
- **"Why it helps"** line for every move, plus a built-in countdown timer and a small celebration when you finish.
- **Smart timing**: waits for a pause in typing, stays quiet during Google Meet / Zoom / Teams calls, resets the timer if you were away from the computer, only runs in your work hours.
- **Water reminders** with a daily glass counter (also adjustable from the popup).
- **20-20-20 eye breaks** on their own timer (optional).
- **Ramadan mode** pauses water reminders during fasting hours.
- **Focus areas** (neck, back, wrists, eyes, legs, stress) make relevant moves appear more often.
- If you're in another app, you get a normal system notification instead; "Show me how" opens the animated guide.
- Ignored cards shrink into a small pill after 2 minutes – they never nag.
- Light & dark mode, reduced-motion support, sound off by default.

## Files
| File | What it does |
|---|---|
| `manifest.json` | Extension config (Manifest V3) |
| `background.js` | Timers, smart checks, stats |
| `exercises.js` | The moves: text + key poses |
| `figure.js` | Motion-graphics engine (turns poses into animated SVG) |
| `card.js` | The break card UI |
| `content.js` | Shows the card on web pages |
| `popup.*`, `options.*`, `library.*`, `break.*` | Toolbar popup, settings, moves library, fallback break window |

## Add your own move
Open `exercises.js`, copy an existing entry, change `id`, `name`, `how`, `why`, `level`, `areas`, and adjust the joint coordinates in its frames (viewBox is 240×180). Reload the extension in `chrome://extensions`.

## Privacy
Everything stays on your computer (Chrome storage). No accounts, no servers, no tracking.

*Move gently – stretches should never hurt. If you have an injury or medical condition, check with a doctor or physiotherapist first.*
