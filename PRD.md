# PRD: OFM Extras for dsh-tui

## Problem
Our Free Model (OFM, the free-model plugin for DeepSeek Harness) gives dsh-tui users no way to change exit IPs, no readiness hint in `/model`, and only an "OK" ping as a model test. Users who hit the free tier's per-IP limit have to leave the terminal for the web page.

## Users
People running **dsh-tui** (or the isolated `dst` copy) with OFM 2.9.3 on Windows.

## What ships (setup.exe, each part optional)
| Component | Effect |
|---|---|
| `dst-ofm` plugin | `/settings → Our Free Model`: proxy pool, outlet on/mode/URL, auto-unlock; `/ofm status`, `/ofm unlock`, `/ofm combos`, `/ofm test [all\|id] [prompt]` |
| OFM patch | `/model` readiness label (● ready, ◐ hit limit, ◌ region-blocked, ? untested, ⛔ lane locked); test endpoint accepts a real prompt |
| Ranked combos | `combo:recommended-free` (ranked ladder), `combo:long-context`, `combo:vision`, `combo:fast` |
| Bun check | Installs Bun if missing (the free lane needs it) |

## Requirements
- Never corrupt OFM: a patch is applied only when every hunk matches exactly; otherwise that copy is skipped untouched.
- Re-running is safe (idempotent); uninstall restores the original OFM text and removes `dst-ofm`.
- Backups of every touched file; nothing secret is read or sent anywhere.
- Works without admin rights (per-user install).

## Out of scope
EAC access (gateway is mainland-China-only), OFM versions other than 2.9.3, macOS/Linux.
