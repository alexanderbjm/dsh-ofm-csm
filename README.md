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
| | `/ofm status`, `/ofm unlock`, `/ofm combos`, `/ofm test [all \| <model>] [prompt]` |
| **OFM patch** | `/model` shows a ready label per model: `● ready` `◐ hit limit` `◌ region-blocked` `? untested` `⛔ lane locked` |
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
node tools/make-hunks.mjs <patched-ofm-dir>   # needs the originals beside it as *.bak-20261205
node test/sandbox-test.mjs                     # end-to-end in a throwaway fake home
node test/dst-ofm-test.mjs                     # the plugin against a fake OFM API
ISCC.exe setup.iss                             # Inno Setup 6 -> dist/OFM-Extras-Setup.exe
```

Details: [DOCUMENTATION.md](DOCUMENTATION.md) · [PRD.md](PRD.md) · [ERD.md](ERD.md)

## License

MIT for this project. The OFM text quoted in `payload/ofm-hunks.json` is OFM's own code under its license, included as `payload/LICENSE-OFM.txt`. Not affiliated with the OFM or DeepSeek Harness authors.
