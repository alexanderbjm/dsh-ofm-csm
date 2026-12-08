<h1 align="center">OFM Extras</h1>

<p align="center">
  <b>Keep DeepSeek Harness web working on free models.</b><br>
  Auto-switch when a model stops, live model readiness, real model tests and ranked fallback combos<br>
  for <a href="https://github.com/Ebony-Vinyl/dsh-our-free-model">Our Free Model</a> (OFM) 2.9.3 in <b>DeepSeek Harness web</b> (<code>dsh web</code>) on Windows.
</p>

<p align="center">
  <a href="../../releases/latest"><img alt="Download" src="https://img.shields.io/badge/download-OFM--Extras--Setup.exe-2f6feb"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows-555">
  <img alt="OFM" src="https://img.shields.io/badge/OFM-2.9.3-555">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-555">
</p>

<p align="center"><img src="docs/images/web-overview.png" alt="DeepSeek Harness web with the /ofm command: usage of all sessions" width="900"></p>

> 中文：为 DeepSeek Harness 网页版（`dsh web`）中的 OFM 2.9.3 提供附加功能：模型停止时自动切换、实时模型可用状态、用真实问题测试模型、按排行榜排序的组合链。下载 Releases 里的 `OFM-Extras-Setup.exe` 运行即可。

## Contents
- [Why](#why)
- [Comparison](#comparison)
- [Install](#install)
- [Using it](#using-it)
- [Configuration](#configuration)
- [What gets installed](#what-gets-installed)
- [Safety and uninstall](#safety-and-uninstall)
- [Build from source](#build-from-source)

## Why
Free models stop often: a per-IP limit, a quota lock on the free lane, an empty reply, a provider error. On its own, each stop ends your turn and you pick another model by hand. OFM Extras keeps the turn going and shows you which models are worth picking.

**Benefits**
- **Turns finish.** When the model stops mid-turn, the same step is retried on a model that is answering right now. You don't resend anything.
- **No guessing which model works.** `/ofm models` lists every model with a label that updates from real turns: `● ready (2m ago)`, `◐ hit limit, back ~19:05`, `⛔ lane locked`.
- **Tests that mean something.** `/ofm test` sends a real question and shows the answer, not an "OK" ping. `test all` skips models already known to be out, so a test never burns quota just to hear "locked" again.
- **A locked free lane comes back on its own.** While the free lane is quota-locked, one probe every 10 minutes reopens it as soon as the limit lifts.
- **Good chains out of the box.** Four ranked combos alternate the free lane and Kilo, so one lane lock never takes out a whole chain.
- **Usage at a glance.** `/ofm usage` shows the tokens of all sessions combined, by day and by model.

## Comparison

| Situation | OFM 2.9.3 alone | With OFM Extras |
|---|---|---|
| A model hits a limit or errors mid-turn | The turn stops with an error; you switch model and resend | The step is retried on a `● ready` model, `combo:recommended-free` first |
| Which models work right now | Not shown in the web model picker | `/ofm models`: a live label per model, updated by every real turn |
| Testing a model | A built-in "Reply with OK" ping | `/ofm test [model] [prompt]`: a real question, the answer and the time |
| Testing everything | — | `/ofm test all` skips the locked free lane and models already out |
| Free lane locked by a 429 | Wait, or clear it on OFM's page | Auto-unlock probe every 10 min, or `/ofm unlock` |
| Fallback chains | Build your own | 4 ranked combos: recommended, long context, vision, fast |
| A chain link that is out | Tried in its turn anyway | Moved to the end of the chain until it recovers |
| Token usage | OFM's page | `/ofm usage` in the chat |
| Kilo's keyless per-IP cap | Fixed | Lifted by setting `OUR_FREE_MODEL_KILO_KEY` to a free Kilo key |

OFM's own settings (exit IP, proxies, outlet, token saver) stay on OFM's settings page in the Harness. OFM Extras does not duplicate them.

## Install
1. Download **`OFM-Extras-Setup.exe`** from [Releases](../../releases/latest).
2. Close DeepSeek Harness web, then run the setup (no admin rights needed). Windows SmartScreen may warn because the exe is unsigned: *More info → Run anyway*.
3. Start `dsh web` again.

**Requirements:** Windows, DeepSeek Harness 0.2 with the web profile, OFM 2.9.3, Node.js. Start `dsh web` once before installing so OFM creates its settings.

## Using it
Type `/` in the composer and pick **ofm**. The composer keeps `/ofm` so you can add a sub-command:

<p><img src="docs/images/command-menu.png" alt="/ofm in the command menu" width="760"><br>
<img src="docs/images/command-args.png" alt="/ofm with the models sub-command typed" width="760"></p>

| Command | Does |
|---|---|
| `/ofm status` | Free lane state, auto-unlock, outlet, combos, recent auto-switches |
| `/ofm models` | Every OFM model with its live ready label |
| `/ofm test <model> [prompt]` | Sends one real request and shows the answer |
| `/ofm test all [prompt]` | Tests every model, skipping those already known to be out |
| `/ofm usage` | Tokens of all sessions: total, today, 7 days, top models |
| `/ofm combos` | The fallback chains, in order |
| `/ofm unlock` | Clears the free-lane lock now |

Results appear in the session as a collapsible row. Commands run inside an open session, so send a first message before using them.

### Live model readiness
<img src="docs/images/ofm-models.png" alt="/ofm models output with ready, locked and untested labels" width="760">

Labels: `● ready (2m ago)` · `○ worked 3h ago` · `◐ hit limit, back ~hh:mm` · `✗ failed` · `◌ region-blocked` · `? untested` · `⛔ lane locked`

### Real model tests
<img src="docs/images/ofm-test.png" alt="/ofm test with a custom prompt and the model's answer" width="760">

### Auto-switch
<img src="docs/images/auto-switch.svg" alt="Auto-switch flow: a stopped model is replaced by a ready one and the step is retried" width="760">

### Status and usage
<img src="docs/images/ofm-status.png" alt="/ofm status output" width="760">
<img src="docs/images/ofm-usage.png" alt="/ofm usage output" width="760">

## Configuration
The defaults suit most people. To change them, open **Settings → Open configuration file** in the Harness (your profile's `cordis.patch.yml`) and add:

```yaml
- id: ofm-extras
  config:
    autoSwitch: true            # retry a stopped step on a ready model
    autoSwitchWaitSeconds: 60   # wait when nothing is ready, then try every model again
    autoUnlockMinutes: 10       # free-lane unlock probe while it is quota-locked (0 = off)
```

Restart `dsh web` to apply. Kilo: set the user environment variable `OUR_FREE_MODEL_KILO_KEY` to a free Kilo account key to lift Kilo's keyless per-IP cap.

## What gets installed
Each part is a checkbox in the setup.

| Component | What it adds |
|---|---|
| **ofm-extras plugin** | Auto-switch, free-lane auto-unlock and `/ofm`, installed into each Harness profile that runs the web app with OFM |
| **OFM patch** | Live ready labels from real turns, real-prompt tests, chains that skip links known to be out, the Kilo key |
| **Ranked combos** | `combo:recommended-free`, `combo:long-context` (~1M), `combo:vision`, `combo:fast`. Combos of your own are kept |
| **Bun** | Installed from bun.sh only if missing (OFM's free lane needs it) |

## Safety and uninstall
- OFM is patched only if every change matches 2.9.3 exactly. An edited copy or another version is left untouched and reported.
- Every file the setup changes is backed up first (`*.ofmx-backup`). Running the setup again is safe.
- Uninstall (Windows Settings → Apps) undoes only the parts you installed: OFM's original code comes back and the plugin is removed. Combos stay.
- Nothing is sent anywhere. The only download is Bun's official installer, and only if you tick it.
- After an OFM update the patch is gone: run the setup again.
- Not included: EAC models. Their gateway only answers from mainland China (OFM issue #989).

## Build from source
```
node --test test/nonstop.test.mjs test/usage.test.mjs
node test/plugin-test.mjs                          # the plugin against a fake OFM route
set OFMX_SOURCE_OFM=<patched OFM 2.9.3 folder>     # originals beside it as *.bak-20261205 / *.bak-20261207
node test/sandbox-test.mjs                         # installer end to end in a throwaway home
node tools/make-hunks.mjs <patched-ofm-dir>        # rebuild payload/ofm-hunks.json
ISCC.exe setup.iss                                 # Inno Setup 6 -> dist/OFM-Extras-Setup.exe
```

Details: [DOCUMENTATION.md](DOCUMENTATION.md) · [PRD.md](PRD.md) · [ERD.md](ERD.md)

## License
MIT for this project. The OFM text quoted in `payload/ofm-hunks.json` is OFM's own code under its license, included as `payload/LICENSE-OFM.txt`. Not affiliated with the authors of OFM or DeepSeek Harness.
