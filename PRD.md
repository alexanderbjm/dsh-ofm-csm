# PRD: OFM Extras for DeepSeek Harness web

## Problem
Our Free Model (OFM, the free-model plugin for DeepSeek Harness) makes free models available in DeepSeek Harness web, but those models stop often: per-IP limits, free-lane quota locks, empty replies, provider errors. Each stop ends the user's turn. The web model picker gives no hint which models are answering right now, and OFM's model test is an "OK" ping.

## Users
People running **DeepSeek Harness web** (`dsh web`) with OFM 2.9.3 on Windows.

## What ships (setup.exe, each part optional)
| Component | Effect |
|---|---|
| `ofm-extras` plugin | Auto-switch to a ready model when a turn's model stops; free-lane auto-unlock; `/ofm status`, `models`, `usage`, `test`, `combos`, `unlock` |
| OFM patch | Live readiness labels from real turns; real-prompt model tests; combos skip links known to be out; Kilo key support |
| Ranked combos | `combo:recommended-free`, `combo:long-context`, `combo:vision`, `combo:fast` |
| Bun check | Installs Bun if missing (the free lane needs it) |

## Requirements
- Never corrupt OFM: a patch is applied only when every hunk matches exactly; otherwise that copy is skipped untouched.
- Re-running is safe (idempotent); uninstall restores the original OFM text and removes the plugin (including the 1.x `dst-ofm`).
- Backups of every touched file; nothing secret is read, stored or sent anywhere.
- The plugin talks to OFM in-process as the Harness owner; it never handles the browser token.
- `/ofm test all` never spends quota on models already known to be out.
- Works without admin rights (per-user install).

## Out of scope
The terminal UI, EAC access (the gateway answers from mainland China only), OFM versions other than 2.9.3, macOS/Linux, duplicating OFM's own settings page (exit IP, proxies, token saver).
