OFM Extras for DeepSeek Harness web  (v2.0.0)
=============================================

Keeps DeepSeek Harness web working on free models. Adds to the Our Free Model
(OFM) plugin 2.9.3:

  * Auto-switch: when a model stops mid-turn (limit, lock, error, empty reply),
    the same step is retried on a "● ready" model, combo:recommended-free first.
    If nothing is ready, it waits and tries again.
  * Free-lane auto-unlock: while the free lane is quota-locked, one probe every
    10 minutes reopens it as soon as the limit lifts.
  * The /ofm command (type / in the composer, pick ofm, then a sub-command):
      /ofm status                    free lane, auto-unlock, combos, switches
      /ofm models                    every model with its live ready label
      /ofm test <model> [prompt]     one real request, shows the answer
      /ofm test all [prompt]         every model; skips ones already known out
      /ofm usage                     tokens of all sessions combined
      /ofm combos | unlock
  * Live ready labels, updated by every real turn:
      ● ready (2m ago)   ○ worked 3h ago   ◐ hit limit, back ~hh:mm   ✗ failed
      ◌ region-blocked   ? untested   ⛔ lane locked
  * Ranked combos: combo:recommended-free, combo:long-context, combo:vision,
    combo:fast. Your own combos are kept.
  * Kilo: set the user environment variable OUR_FREE_MODEL_KILO_KEY to a free
    Kilo account key to lift the keyless per-IP limit.
  * Bun check (OFM's free lane needs Bun).

Requirements: Windows, DeepSeek Harness 0.2 with the web profile, OFM 2.9.3,
Node.js. Start "dsh web" once before installing.

Close DeepSeek Harness web before running setup: a running OFM would overwrite
the new combos, so setup skips them while it is open. Start "dsh web" again
afterwards.

Safe to run again. Every file it changes is backed up first (*.ofmx-backup),
and an OFM copy that does not match 2.9.3 exactly is left untouched.
Uninstall (Windows Settings -> Apps) restores OFM's original code and removes
the plugin. Your combos stay. After an OFM update, run this setup again.

Not included: EAC models. Their gateway only answers from mainland China.
