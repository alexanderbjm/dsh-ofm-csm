# OFM Extras: technical documentation

> ID: Installer Windows untuk menambahkan plugin `dst-ofm`, patch OFM (label kesiapan di `/model`, tes dengan prompt nyata) dan combo berperingkat ke dsh-tui. Aman dijalankan ulang; uninstall mengembalikan file asli.

## Layout
```
ofm-extras/
  payload/            everything the installer copies to the user's machine
    install.mjs       the installer (Node, no dependencies)
    dst-ofm/          the plugin (index.js, package.json, cordis.patch.yml)
    ofm-hunks.json    exact text replacements for OFM 2.9.3
    combos.json       the ranked combos
    LICENSE-OFM.txt   MIT notice for the OFM text quoted in the hunks
  tools/make-hunks.mjs  builds ofm-hunks.json from original vs patched OFM files
  test/sandbox-test.mjs end-to-end test in a fake home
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
node tools/make-hunks.mjs <ofm-dir>     # reads *.bak-20261205 originals next to patched files
node test/sandbox-test.mjs
"%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" setup.iss
```

## Limits
- OFM 2.9.3 only; other versions are detected and skipped.
- After an OFM update the patch is gone; run the installer again.
- The exe is unsigned, so Windows SmartScreen will warn on first run.
- Don't run the exe from inside a folder DSH's sandbox manages: DSH can put an `Everyone DENY (S,DC)` rule on it, and Inno's setup then fails (exit 1) or hangs. Building there is fine; run a copy from elsewhere (e.g. Downloads).
- `fs.realpathSync` returns `UNKNOWN` on junctions when node is started from the Inno setup; `install.mjs` follows links by hand as a fallback. `OFMX_DEBUG=1` prints why a path did not resolve.
- Tests: `node test/sandbox-test.mjs` (script) and `OFMX_TEST_EXE=<copy of setup.exe outside DSH-managed folders> node test/sandbox-test.mjs` (real exe, silent).
