OFM Extras for dsh-tui  (v1.0.1)
================================

Adds to dsh-tui / dst, on top of the Our Free Model (OFM) plugin 2.9.3:

  * /settings -> Our Free Model -> "Exit IP": free-lane proxy pool and outlet,
    so you can change IP without the web page. Saving unlocks the free lane.
  * /ofm status | unlock | combos | test
      /ofm test                     tests every model with a real question
      /ofm test <model> <prompt>    tests one model with your own prompt
  * /model shows a ready label per model:
      ● ready   ◐ hit limit   ◌ region-blocked   ? untested   ⛔ lane locked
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
