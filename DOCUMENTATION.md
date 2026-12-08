# OFM Extras: technical documentation

> Windows installer that adds the `ofm-extras` plugin, an OFM 2.9.3 patch and ranked combos to **DeepSeek Harness web**. Safe to re-run; uninstall restores the original files.

## Layout
```
ofm-extras/
  payload/              everything the installer copies to the user's machine
    install.mjs         the installer (Node, no dependencies)
    ofm-extras/         the plugin: index.js (/ofm, auto-unlock, OFM API calls), nonstop.js (auto-switch),
                        usage.js (/ofm usage), package.json, cordis.patch.yml
    ofm-hunks.json      exact text replacements for OFM 2.9.3 (index.js, src/adapter.js, src/core.js,
                        src/kilo.js, src/model-test.js)
    combos.json         the ranked combos
    LICENSE-OFM.txt     MIT notice for the OFM text quoted in the hunks
  docs/images/          README screenshots (taken from a clean demo home) and the auto-switch diagram
  tools/make-hunks.mjs  builds ofm-hunks.json from original vs patched OFM files
  test/                 plugin-test.mjs, sandbox-test.mjs, nonstop.test.mjs, usage.test.mjs
  setup.iss             Inno Setup script -> dist/OFM-Extras-Setup.exe
```

## How the installer works
1. Finds Harness homes: `%DSH_HOME%` and `~/.dsh` (override for tests: `OFMX_HOME_ROOTS`, `;`-separated).
2. For each profile with OFM, resolves the real OFM path (links deduped, so a shared copy is patched once).
3. **OFM patch:** for every hunk, the new text present → already done; the old text present exactly once → apply; anything else → skip this OFM copy with no change. All hunks of a file are applied in memory first and written once, after a `.ofmx-backup` copy.
4. **Plugin:** only profiles whose bundles include both `@deepseek-ai/dsh-web-app` and `dsh-our-free-model`. Copies to `<profile>/vendor/ofm-extras`, adds `"ofm-extras": "link:..."` to `package.json` dependencies and to `dsh.profile.bundles`, creates the `node_modules/ofm-extras` junction, and writes an `.ofmx-installed` marker.
5. **Combos:** merged by id into `<home>/our-free-model/settings.json` (backup first). Skipped while a Harness process runs on that home, because a running OFM writes its in-memory settings back.
6. **Bun:** looked up where OFM looks; if missing, the official `bun.sh/install.ps1` runs.
7. `--uninstall` applies the hunks in reverse (new → old) and removes the plugin, under its current name or the 1.x name `dst-ofm`, but only copies that carry the installer's marker. Combos are left in place.

CLI: `node install.mjs [--uninstall] [--components=ofm-extras,ofm-patch,combos,bun] [--log=<file>]`

## How the plugin reaches OFM
The web build admits `/api` calls only from an authenticated browser. The plugin therefore does not use HTTP. It looks up OFM's route with `webServer.match('/api/our-free-model/…')` and calls the handler in-process with an in-memory request and response. It authenticates as an owner `Peer` from the Harness `connection` service, which is the same principal the signed-in browser has. No token or cookie is read or stored.

## Plugin behaviour
- **`/ofm`** is registered with `input: { hint }`, so the web composer keeps `/ofm` as a chip and lets the user type a sub-command. Without `input` the web UI runs a command the moment it is picked.
- **Auto-switch** (`nonstop.js`) hooks `agent/request-error` and `agent/request`. When a model stops (limit, lock, error, empty or cut-off reply), the same step is retried on a model whose OFM label starts with `● ready`: `combo:recommended-free` first, then other combos, then single models. If nothing is fresh, it uses models labelled `○` or `?`. If nothing is available, it waits `autoSwitchWaitSeconds` and gives every model another try. A model the user picks wins over the switch. Each switch adds the Harness's usual "model changed" notice to the session.
- **Auto-unlock:** while the free lane has a quota lock, every `autoUnlockMinutes` it clears the lock and sends one test request through OFM's normal path. A success keeps the lane open; a 429 makes OFM lock it again with a fresh window.
- **`/ofm models`** prints each model's label from `llm.listModels('our-free-model')`. The patch puts the label first in each model's description, and the web model picker does not show descriptions.
- **`/ofm test`** runs at most 3 requests at a time, because the free lane meters per IP. `all` skips:
  - free-lane models while the lane is locked, including when a free-lane test in the same run trips the lock;
  - models labelled `◐` (hit limit) or `⛔` (lane locked).

  A model named on its own is always tested.

## What the OFM patch changes
- Every real turn on a channel model (Kilo, aggregate) also records a passive verdict. A passive verdict beats an older manual test, so labels follow real use.
- Only Kilo's keyless per-IP cap (`PROMOTION_MODEL_LIMIT_REACHED`) marks every Kilo model, with a recheck after 30 min. `OUR_FREE_MODEL_KILO_KEY` is sent as `Authorization: Bearer` to lift the cap.
- Combos put links known to be out last at each step (`outLast` in adapter.js).
- The test route accepts an optional real `prompt` and returns the answer text.

## Rebuild
```
node --test test/nonstop.test.mjs test/usage.test.mjs
node test/plugin-test.mjs
set OFMX_SOURCE_OFM=<patched OFM dir>   # originals beside it as *.bak-20261205 / *.bak-20261207
node test/sandbox-test.mjs
node tools/make-hunks.mjs <ofm-dir>
"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" setup.iss
```
`OFMX_TEST_EXE=<copy of setup.exe outside DSH-managed folders> node test/sandbox-test.mjs` runs the real exe silently.

## Limits
- OFM 2.9.3 only; other versions are detected and skipped.
- After an OFM update the patch is gone: run the installer again.
- Plugin settings are not shown in the Harness Settings UI. They are set in the profile's `cordis.patch.yml` (see the README).
- The exe is unsigned, so Windows SmartScreen warns on first run.
- Don't run the exe from inside a folder the Harness sandbox manages: the sandbox can put an `Everyone DENY (S,DC)` rule on it, and Inno's setup then fails (exit 1) or hangs. Run a copy from elsewhere (e.g. Downloads).
- `fs.realpathSync` returns `UNKNOWN` on junctions when node is started from the Inno setup; `install.mjs` follows links by hand as a fallback. `OFMX_DEBUG=1` prints why a path did not resolve.
