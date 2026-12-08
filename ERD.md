# ERD: OFM Extras

No database. These are the on-disk things the installer reads and writes.

```mermaid
erDiagram
  HOME ||--o{ PROFILE : contains
  HOME ||--o| OFM_SETTINGS : "our-free-model/settings.json"
  PROFILE ||--o| OFM_INSTALL : "node_modules/dsh-our-free-model (may be a link)"
  PROFILE ||--o| PLUGIN : "vendor/ofm-extras + node_modules/ofm-extras junction (web profiles)"
  OFM_INSTALL ||--|{ PATCHED_FILE : "index.js, src/adapter.js, src/core.js, src/kilo.js, src/model-test.js"
  PATCHED_FILE ||--o| BACKUP : "*.ofmx-backup"
  OFM_SETTINGS ||--o{ COMBO : combos
  HUNK }|--|| PATCHED_FILE : "applies to"

  HOME { string path "~/.dsh, $DSH_HOME" }
  PROFILE { string name "web, desktop..." json package_json "dependencies, dsh.profile.bundles" }
  OFM_INSTALL { string realPath "deduped across profiles" string version "2.9.3" }
  HUNK { string file string old "exact text incl. context" string new }
  COMBO { string id "combo:*" string[] models string strategy }
  PLUGIN { string name "ofm-extras (1.x: dst-ofm)" string marker ".ofmx-installed" }
```

Rules
- An OFM install is identified by its real path, so a copy shared by two profiles is patched once.
- `ofm-extras` goes only into profiles whose bundles include `@deepseek-ai/dsh-web-app` and `dsh-our-free-model`.
- Uninstall removes `ofm-extras` or the 1.x `dst-ofm` only where the `.ofmx-installed` marker shows the installer put it there.
- Combos are merged by `id`: ours replace same-id entries, the user's other combos stay.
