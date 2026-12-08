# OFM Extras: technical documentation

> Windows installer that adds the `dst-ofm` plugin, an OFM patch (ready labels in `/model`, tests with real prompts) and ranked combos to dsh-tui. Safe to re-run; uninstall restores the original files.

## Layout
```
ofm-extras/
  payload/            everything the installer copies to the user's machine
    install.mjs       the installer (Node, no dependencies)
    dst-ofm/          the plugin (index.js, nonstop.js = auto-switch, usage.js = /ofm usage + status bar,
                      package.json, cordis.patch.yml)
    ofm-hunks.json    exact text replacements for OFM 2.9.3 (index.js, src/adapter.js, src/core.js,
                      src/kilo.js, src/model-test.js)
    combos.json       the ranked combos
    LICENSE-OFM.txt   MIT notice for the OFM text quoted in the hunks
  tools/make-hunks.mjs  builds ofm-hunks.json from original vs patched OFM files
  test/sandbox-test.mjs end-to-end test in a fake home
  test/dst-ofm-test.mjs the plugin against a fake OFM API
  test/nonstop.test.mjs, test/usage.test.mjs   unit tests (node --test)
  setup.iss           Inno Setup script -> dist/OFM-Extras-Setup.exe
```

## How the installer works
1. Finds homes: `%DSH_HOME%`, `~/.dsh`, `~/.dst/home` (override for tests: `OFMX_HOME_ROOTS`, `;`-separated).
2. For each profile with OFM, resolves the real OFM path (links deduped).
3. **OFM patch:** for every hunk, the new text present → already done; the old text present exactly once → apply; anything else → skip this OFM copy with no change. All hunks of a file are applied in memory first and written once, after a `.ofmx-backup` copy.
4. **dst-ofm:** copies to `<profile>/vendor/dst-ofm`, adds `"dst-ofm": "link:..."` to `package.json` dependencies and to `dsh.profile.bundles`, creates the `node_modules/dst-ofm` junction.
5. **Combos:** merged by id into `<home>/our-free-model/settings.json` (backup first). A running dsh-tui keeps its old combos until restarted.
6. **Bun:** looks where OFM looks; if missing, runs the official `bun.sh/install.ps1`.
7. `--uninstall` applies hunks in reverse (new → old) and removes the dst-ofm wiring; combos are left in place.

CLI: `node install.mjs [--uninstall] [--components=dst-ofm,ofm-patch,combos,bun] [--yes]`

## Rebuild
```
node tools/make-hunks.mjs <ofm-dir>     # per file, the first of *.bak-20261205 / *.bak-20261207 next to it is the original
node test/sandbox-test.mjs
node test/dst-ofm-test.mjs
node --test test/nonstop.test.mjs test/usage.test.mjs
"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" setup.iss
```

## What the 1.1 patch adds (live status)
- Every real turn on a channel model (Kilo, aggregate) also records a passive verdict; a passive verdict beats an older manual test, so `/model` labels follow real use: `● ready (2m ago)`, `○ worked 3h ago`, `◐ hit limit, back ~hh:mm`, `✗ failed`.
- Only Kilo's keyless per-IP cap (`PROMOTION_MODEL_LIMIT_REACHED`) marks every Kilo model; recheck after 30 min. Set `OUR_FREE_MODEL_KILO_KEY` to a free Kilo account key to lift the cap (sent as `Authorization: Bearer`).
- Combos put links known to be out last at each step (`outLast` in adapter.js).

## dst-ofm auto-switch and usage
- `nonstop.js` hooks `agent/request-error` and `agent/request`: when a model stops (limit, lock, error, empty or cut-off reply) the same step is retried on a `● ready` model (combo:recommended-free first, then other combos, then single models). Nothing fresh: models labelled `○`/`?`. Nothing at all: wait (default 60 s), then everyone gets another try. Settings: `/settings → Our Free Model → Auto-switch`.
- `/ofm usage`: all-session totals from OFM's `/stats`. Status bar cell `OFM <today> today · <total>` (refresh 30 s, hover for details).

## Limits
- OFM 2.9.3 only; other versions are detected and skipped.
- After an OFM update the patch is gone; run the installer again.
- The exe is unsigned, so Windows SmartScreen will warn on first run.
- Don't run the exe from inside a folder DSH's sandbox manages: DSH can put an `Everyone DENY (S,DC)` rule on it, and Inno's setup then fails (exit 1) or hangs. Building there is fine; run a copy from elsewhere (e.g. Downloads).
- `fs.realpathSync` returns `UNKNOWN` on junctions when node is started from the Inno setup; `install.mjs` follows links by hand as a fallback. `OFMX_DEBUG=1` prints why a path did not resolve.
- Tests: `node test/sandbox-test.mjs` (script) and `OFMX_TEST_EXE=<copy of setup.exe outside DSH-managed folders> node test/sandbox-test.mjs` (real exe, silent).
