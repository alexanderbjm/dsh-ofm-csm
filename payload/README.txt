OFM Extras for dsh-tui  (v1.1.0)
================================

Adds to dsh-tui / dst, on top of the Our Free Model (OFM) plugin 2.9.3:

  * Auto-switch: when a model stops (limit, lock, error, empty reply), the same
    step is retried on a "● ready" model, combo:recommended-free first. Nothing
    ready: it waits and tries again. /settings -> Our Free Model -> Auto-switch.
  * /settings -> Our Free Model -> "Exit IP": free-lane proxy pool and outlet,
    so you can change IP without the web page. Saving unlocks the free lane.
  * /ofm status | usage | unlock | combos | test
      /ofm usage                    tokens of all sessions combined
      /ofm test                     tests every model with a real question
      /ofm test <model> <prompt>    tests one model with your own prompt
  * Status bar: "OFM <today> today · <total>" (hover for details).
  * /model shows a live ready label per model, updated by every real turn:
      ● ready (2m ago)   ○ worked 3h ago   ◐ hit limit, back ~hh:mm   ✗ failed
      ◌ region-blocked   ? untested   ⛔ lane locked
  * Combos skip models known to be out. Kilo: set the user environment
    variable OUR_FREE_MODEL_KILO_KEY to a free Kilo account key to lift the
    keyless per-IP limit.
  * Ranked combos: combo:recommended-free, combo:long-context, combo:vision, combo:fast
  * Bun check (the free lane needs Bun).

Requirements: Windows, dsh-tui (or dst) with OFM 2.9.3, Node.js.

Safe to run again. Every file it changes is backed up first (*.ofmx-backup), and
an OFM copy that does not match 2.9.3 exactly is left untouched.
Uninstall (Windows Settings -> Apps) restores OFM's original code and removes
dst-ofm. Your combos stay.

Close dsh-tui / dst and dsh web before running setup: a running OFM would
overwrite the new combos, so setup skips them while dsh is open.
After installing, start dsh-tui / dst again.
After an OFM update, run this setup again to re-apply the patch.

Not included: EAC models. Their gateway only answers from mainland China.
