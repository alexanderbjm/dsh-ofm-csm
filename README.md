# OFM Extras for dsh-tui

Extras for [Our Free Model](https://github.com/Ebony-Vinyl/dsh-our-free-model) (OFM) 2.9.3 in **dsh-tui** on Windows: change your exit IP from the terminal, see which models are ready, test models with real prompts, and get ranked fallback combos.

> 中文：为 dsh-tui 中的 OFM 2.9.3 提供附加功能：在终端里切换出口 IP、在 `/model` 显示模型可用状态、用真实问题测试模型，以及按排行榜排序的组合链。下载 Releases 里的 `OFM-Extras-Setup.exe` 运行即可。

## Install

1. Download **`OFM-Extras-Setup.exe`** from [Releases](../../releases/latest).
2. Close dsh-tui and dsh web, then run it (no admin needed). A running OFM would overwrite the new combos, so setup skips them while dsh is open. Windows SmartScreen may warn because the exe is unsigned: *More info → Run anyway*.
3. Restart dsh-tui.

Needs: Windows, dsh-tui with OFM 2.9.3, Node.js.

## What you get

| Component | Adds |
|---|---|
| **dst-ofm plugin** | `/settings → Our Free Model → Exit IP`: free-lane proxy pool and outlet (subscription or proxy). Saving unlocks the free lane. |
| | **Auto-switch**: when a model stops (limit, lock, error, empty or cut-off reply), the same step is retried on a `● ready` model, `combo:recommended-free` first. Nothing ready: it waits and tries again; the turn never ends on its own. `/settings → Our Free Model → Auto-switch` (on/off, wait seconds) |
| | `/ofm usage`: tokens of all sessions combined (today, 7 days, total, top models), plus a status-bar cell `OFM <today> today · <total>` |
| | `/ofm status`, `/ofm unlock`, `/ofm combos`, `/ofm test [all \| <model>] [prompt]` |
| **OFM patch** | `/model` shows a live ready label per model, updated by every real turn: `● ready (2m ago)` `○ worked 3h ago` `◐ hit limit, back ~hh:mm` `✗ failed` `◌ region-blocked` `? untested` `⛔ lane locked` |
| | Combos skip links known to be out. Kilo: set `OUR_FREE_MODEL_KILO_KEY` to a free Kilo account key to lift the keyless per-IP cap |
| | Model tests send a real question (default: a pineapple recipe) and show the answer |
| **Ranked combos** | `combo:recommended-free`, `combo:long-context` (~1M), `combo:vision`, `combo:fast`. Free-lane and Kilo models alternate, so one free-lane limit lock never takes out a whole chain. Your own combos are kept. |
| **Bun** | Installed from bun.sh only if missing (the free lane needs it) |

Each component is a checkbox in the setup.

## Safety

- OFM is patched only if every change matches 2.9.3 exactly; an edited copy or another version is left untouched and reported.
- Every changed file is backed up first (`*.ofmx-backup`). Re-running is safe.
- Uninstall (Windows Settings → Apps) undoes only the parts you installed: OFM's original code comes back and dst-ofm is removed. Combos stay.
- Nothing is sent anywhere; the only download is Bun's official installer, and only if you tick it.
- After an OFM update the patch is gone: run the setup again.

## Not included

EAC models: their gateway only answers from mainland China (see OFM issue #989).

## Build from source

```
node tools/make-hunks.mjs <patched-ofm-dir>   # needs the originals beside it as *.bak-20261205 / *.bak-20261207
node test/sandbox-test.mjs                     # end-to-end in a throwaway fake home
node test/dst-ofm-test.mjs                     # the plugin against a fake OFM API
node --test test/nonstop.test.mjs test/usage.test.mjs
ISCC.exe setup.iss                             # Inno Setup 6 -> dist/OFM-Extras-Setup.exe
```

Details: [DOCUMENTATION.md](DOCUMENTATION.md) · [PRD.md](PRD.md) · [ERD.md](ERD.md)

## License

MIT for this project. The OFM text quoted in `payload/ofm-hunks.json` is OFM's own code under its license, included as `payload/LICENSE-OFM.txt`. Not affiliated with the OFM or DeepSeek Harness authors.
