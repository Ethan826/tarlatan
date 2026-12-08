# Dogfood-27: the check gates, and the switch from `check.sh`

## Task

Slice G of [the shared session record plan](2026-12-05-shared-session-record-plan.md)
(renumbered from dogfood-25 by the owner on 2026-12-06), which builds
the check gates of section 5 of [the design](2026-12-05-shared-session-record-design.md)
(approved by the owner on 2026-12-05), the review brief's "Checks on
this tree" and `next`'s `tl check` line from its section 6, and close's
check lines. Read the design's sections 4, 5, 6, 8 and 9, the plan's
"Global constraints", "Review Focus" and "Slice G", and dogfood-26's
task ([2026-12-07-dogfood-26-task.md](2026-12-07-dogfood-26-task.md))
for the slice this one builds on; they are inside this worktree. This
slice starts from the commit that lands Codex editing (3ad741a, after
dogfood-26's 266b8d4 and the Bun 1.4.5 pin 4170c6d). It also carries
dogfood-26's open findings (Carried from dogfood-26, below).

Today `tl check` records a check and gates nothing: dogfood-26 left
`review` and `close --finished` running with checks configured and no
check (its table's row "No gate yet"). After this task, with a `checks`
block configured, `review` and `close --finished` need a completed check
(`Passed` or `Failed`) or a waiver on the session's current tree; the
review brief shows that check; close prints it; and `next` names `tl
check` until one stands. A failing check refuses nothing. Without
`checks` nothing changes. Then the coordinator switches tarlatan's own
sessions from `~/.config/tarlatan/check.sh` to `tl check`.

The code this slice changes: the rules matrix
(`src/features/command-rules-matrix.ts`, 249 lines after slice F:
`review`'s row at `:122`, close's through `closeRules`,
`src/features/command-rules-review.ts:117`); the log phase
(`logRefusals`, `src/features/command-rules-restore.ts:75`, run by
`requireLogPhase`, `src/program/command-start.ts:210`); the gate's
neighbor `closeGate` (`src/features/command-rules-gate.ts:183`, 246
lines); the facts a rule reads (`CommandChecks`,
`src/features/command-checks.ts:56`, and `presumedChecks`,
`src/program/command-start.ts:155`); `next` (`nextCandidates`,
`src/features/next.ts:96`, 236 lines; `checksFor`,
`src/program/next-checks.ts:50`); the review brief (`reviewBrief`,
`src/format/brief.ts:154`, 240 lines, built in
`src/program/review-prepared.ts:173`, 248 lines); close
(`src/program/handoff.ts`, its module comment's steps 1 to 5;
`FinishedClose` and `shownClose`, `src/program/close-batch.ts:62`,
`:107`). From slice F, as landed in 266b8d4: the check facts
(`CheckFacts`, `runRefusals`, `waiveRefusals`, `completedOn`,
`waivedOn`, `src/features/check-admission.ts`), the session's checks
and waivers (`sessionCheckItems`, `src/features/check-record.ts`),
status's `checks.satisfied` (`sessionChecksOf`,
`src/features/check-status.ts`; `ShownCheck`, `ShownWaiver`,
`src/domain/check-status.ts`), the `checks` setting, and
`CheckCommandRecorded`'s `outputFile` and `outputDigest`.

This task has not yet been reviewed with `tl task review`.

### Input domain

Configurations with and without `checks`, and one whose block changed
after a check. Sessions in every state; reviews of every kind (first,
since-last, a re-review after an overrule, an owed gate review) with
and without `--waive` under a quota hold; `close --finished` with and
without `--without-gate`. A current tree with no check, a check in
progress, an interrupted check, a `NotRun`, a `Passed`, a `Failed`, a
waiver, a check of another tree or another session, and a tree reached
again by `back-up` or `retry`. Logs written by the slice F build at
format 4 and 5 with a session open mid-correction or awaiting close; a
log holding checks while the configuration has none. Outputs empty,
under and over 120 lines, with lines of a megabyte, bytes that are not
UTF-8, NULs, runs of backticks, a final newline or none; output files
missing, unreadable or changed since their digest.

Out of scope (do not build): changes to Codex editing (landed in
3ad741a, built outside this loop per the owner's 2026-12-07 ruling);
changes to `tl check`, its events, the log format or status beyond the
carried findings C2 to C5 (ruling 14); a check
gate on `implement`, `correct`, `change` or `back-up`; checks in the
correction brief (the design names none); a Seatbelt profile for checks
and a read-only drift probe for `status` (roadmap, after slice G); the
TTY gate over `tl check waive` (project 3); the v0.3.0 release and its
changelog section; other targets' configurations.

### Rulings for this task (do not reopen)

Rulings marked *owner to confirm* change behavior a user sees and wait
for the owner; the rest are the coordinator's, from the design and the
existing precedents.

1. **The gate** (design section 5). A Features rule, `onCheckedTree`,
   refuses `CheckRequired { tree }` (*owner to confirm* the name and
   payload) when `checks` is configured, a session is open with a known
   current tree, and the log holds, for that session and that tree, no
   `CheckEnded` with `Passed` or `Failed` and no `CheckWaived`.
   `NotRun`, an interrupted check and a check in progress do not count;
   a check or waiver of another tree or session never counts (P4). It
   judges nothing with no session or no current tree, where the state
   rule or `CurrentTreeUnknown` refuses. It joins `review`'s row (every
   kind of review, the owed gate included) after `departure(review)`,
   and `close --finished`'s after `closeGate(close)`; `--waive` (a quota
   waiver) and `--without-gate --note` (the gate review's waiver) do not
   skip it; `tl check waive` is the one way past. The matrix is at 249
   lines: move rows into a module of their own as needed.
2. **From the log alone** (F5 of dogfood-26's review, the lock scope).
   The gate reads the log and the configuration only, so it joins
   `logRefusals` for `Review` (after `departureRefusals`) and
   `SessionClose` (after `closeGate`), and a refusal comes before the
   settle step, any pin check or snapshot, and stages and appends
   nothing, under the lock the command already takes. The README's
   step 1 lists (`src/program/README.md:43`, handoff.ts's module
   comment) name it.
3. **The facts** (dogfood-14 owner ruling 2: `next`'s verdict is
   exactly `allowed`). `CommandChecks` gains the check facts: whether
   `checks` is configured, and the session's checks and waivers from
   the log; the running checks, which need a process listing, only for
   `check` and `check waive`. `presumedChecks` carries the real facts,
   as it carries the owner's real `--attest`. Slice F's
   `runRefusals` and `waiveRefusals` become rules in the `RunCheck` and
   `WaiveCheck` rows, so `allowed` alone decides those commands too, and
   slice F's Program admission reports each refusal once. Review and
   close take no listing.
4. **Sessions open at the release** (design section 5). No marker, no
   migration, no event and no format change in this slice. A check or
   waiver the slice F build recorded counts. A session awaiting
   correction corrects as before; its next review asks for `tl check`.
5. **"Checks on this tree"** (design section 6; *owner to confirm* the
   bounds and the lead's wording). Every session review brief (whole and
   since-last, either client, the gate included; not the task review)
   gains the section after "Logged changes since the last review" and
   before the handoff, when a completed check or waiver stands on the
   reviewed tree (status's `satisfied` rule); otherwise no section, so a
   target without `checks` sees today's brief. For a check: the lead
   "Tarlatan ran these commands on a fresh export of this tree; their
   endings are recorded, not claimed. Report a command that did not
   exit 0 as a finding unless a ruling covers it.", then per entry in
   order its name, argv, ending and duration, and for an entry with an
   output file the last 120 lines (named constant; a final newline ends
   the last line and adds none) and at most 8,192 bytes, cut at the
   start on a character boundary under the line "(earlier output
   omitted)" when cut; `Skipped` and `NotStarted` show the ending only.
   Bytes are decoded leniently (each invalid sequence becomes U+FFFD);
   each NUL becomes U+FFFD, since a NUL cannot pass in an argument (the
   dogfood-25 gate's F1). Each tail sits in a fence longer than any
   backtick run in it, as `brief-patch.ts` does. For a waiver: "The
   owner waived the check of this tree; no command ran." and its note.
   The section is in its own module (`brief.ts` is 218 lines); Format
   reads no file. It counts as fixed text in `fittedBrief`; patches
   become pointers first, and `BriefTooLarge` stands as today.
6. **Output files** (as dogfood-25 ruling 14; *owner to confirm*).
   Program reads each output file the section shows. A file whose
   SHA-256 differs from `outputDigest` refuses the review with
   `CheckOutputChanged { opId, index, path }`; a missing or unreadable
   one fails it with `CheckOutputUnreadable { opId, index, path }`. Both
   stop before batch I and follow `FindingsFileUnreadable`'s precedent
   (`src/program/session-errors.ts:157`), waiver expiry included.
7. **Close** (design section 5; *owner to confirm*). `FinishedClose`
   gains `check`, right after `attests`: the completed check or waiver
   on the final tree, encoded as status encodes `satisfied` (a
   `ShownCheck` with each entry's name, argv, ending and duration, or a
   `ShownWaiver`); absent when there is none, so a close without
   `checks` prints today's bytes. No event changes.
8. **Next** (design section 6; *owner to confirm* the place and that
   it is always listed). `nextCandidates` lists `check` (`RunCheck`
   without `--again`) between `implement` and `review`, judged by
   `allowed` like every line: refused with `ChecksNotConfigured` where
   no block is configured, `AlreadyChecked` once a check completed. It
   lists neither `check --again` nor `check waive`, owner acts for
   exceptions. `checksFor` takes the facts from what `status` read
   (slice F's listing included); `next` writes nothing.
9. **Who runs what** (as dogfood-26 ruling 12). The implementer writes
   every test and runs only `bun run docs`, `bun run check` (whose own
   git calls are allowed) and `rg`. The coordinator runs, outside the
   sandbox, the full suite, the tests that spawn `tl` or real git, the
   base run and the mutation runs, and returns each as a ruling.
10. **Test-first; prose; existing tests** (as dogfood-26 ruling 13).
    No existing test file may lose a test or an assertion; new cases go
    in new files. The one exception is slice F's "No gate yet" test
    (`noGateYet`, `test/facade/cli-check.test.ts:94`, and its
    `it` at `:123`), which this slice inverts: its assertions become the
    gate's, listed
    in the handoff. Surgical updates that keep every assertion are
    allowed where `CommandChecks` is built literally and in the
    candidate lists of `next` (Rules lists each).
11. **The switch** (plan, slice G step 4; coordinator's work, not the
    implementer's; *owner to confirm* the block). Tarlatan's
    configuration gains: `setup` `cp -cR <owner checkout>/node_modules .`
    (300 s); `docs` `bun run docs` (600 s); `check` `bun run check`
    (900 s, `stopOnFailure`); `test` `bun run test` (1,800 s). Unlike
    `check.sh`, which stops on any failure, a failing `docs` does not
    stop `check` and `test`. The export has no git directory, and the
    prose gate lists files with `git ls-files`
    (`tools/prose/check.sh:13`, also run by `test/lint/prose.test.ts`'s
    whole-repository case), so `check` and `test` would fail there;
    TypeDoc's source links (`typedoc.json`, warnings as errors) may too.
    The plan: `setup` runs `sh -c 'cp -cR <path>/node_modules . && git
    init -q'`, which changes no gate (in a fresh repository `ls-files
    --others --exclude-standard` lists the snapshot's coverage). The
    alternative, a prose gate that falls back to `find`, changes a check
    script and needs its own ruling; it is taken only if the dry run in
    Steps shows `git init` does not make the two agree.
12. **Protected paths under `node_modules`** (owner, 2026-12-08). An
    editing step that changes an `AGENTS.md` or `CLAUDE.md` inside
    `node_modules` ends `ProtectedPathChanged`, as Codex editing built
    it; that is intended. The implementer does not install, update or
    delete packages; the coordinator makes any `node_modules` change by
    hand outside the session.
13. **Scope** (owner, 2026-12-08). Dogfood-27 keeps its scope: slice G
    and the carried findings below, all in v0.3.0. Nothing else joins
    it; a new finding goes to the roadmap.
14. **Carried from dogfood-26** (owner, 2026-12-08; the roadmap's
    "Carried from dogfood-26"). Each keeps its finding's name.
    - C1 (second gate F1): the `Review incomplete:` marker scan
      (`src/format/review-incomplete.ts`, 250 lines) still misreads
      fences: a line of three backticks whose info string holds a
      backtick opens a false fence and hides the marker, and a `>`
      inside an open top-level fence can close it. Replace the
      hand-written CommonMark subset with markdown-it 14.3.3 in its
      `commonmark` preset (owner, 2026-12-08: already locked as
      TypeDoc's dependency; MIT; six small dependencies). The
      coordinator records it in `docs/dependency-intake.md` and adds
      it, pinned exactly, to `dependencies`, with `@types/markdown-it`
      (markdown-it ships no types) to `devDependencies`, in the base
      commit before implement. Format may import it, as Format imports
      `picomatch` (`src/format/test-command-patterns.ts:4`); the
      parser decides which lines are code; what counts as the marker
      stays tarlatan's rule. Both cases, and
      every existing case of the scanner's tests, stay as tests.
    - C2 (third gate F1): status's liveness reread can pair a newer
      check with the older current tree. Build the session and its
      checks from one log position.
    - C3 (third gate F2): `--follow` rescans the whole unfinished line
      on each poll. Scan only the new bytes.
    - C4 (third gate F3): `cli-check-c8` probes cleanup at the export,
      and kills `tl` after `CheckEnded` and before cleanup (a test that
      spawns `tl`, so the coordinator runs it, ruling 9).
    - C5 (third gate F4 and review 7's R9): tests for
      `CurrentTreeUnknown` on `check` and `check waive`; for a
      successful waive's exact stdout; that
      `src/program/production-check.ts:79` passes `--follow` to
      `followerOf` (`src/program/check-follow.ts:96`); and that
      `src/program/status-fields.ts:81` passes the reread to `stateWithRereadChecks`
      (`src/program/status-check-state.ts:66`).

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The gate (ruling 1), through Program with real snapshots and `checks` configured: `review_pass, hand_edit, change, close --finished` refuses exactly `CheckRequired` naming the changed tree, appending nothing; with `check` before the close it passes; `review_changes, overrule, hand_edit, change, re-review` refuses, and passes after `check`; a first review after `implement` refuses, and passes after `check` and after `check waive`. | A gate keyed on any check in the session. |
| What counts (ruling 1): `Failed` passes; `NotRun`, an interrupted check, a check in progress, a check of the previous tree and another session's check of this tree each refuse; a back-up and a retry to a checked tree pass with no new check; a configuration changed after the check still passes. | `NotRun` counted; a check keyed on the op, not the tree. |
| No skip (ruling 1): under a quota hold, `review --waive` refuses `CheckRequired`; with a gate owed, `close --finished --without-gate --note` refuses exactly `CheckRequired`. *Guard:* the owed gate review after a passing since-last review on an unchanged, checked tree runs with no new check. | `--waive` or `--without-gate` passing the gate; a check demanded per review. |
| *Guard:* no `checks` configured, with and without checks in the log: `review` and `close --finished` run as today, and their rule lists and briefs are unchanged. | A gate wired without configuration. |
| Log phase (ruling 2): a refused review stages nothing, takes no snapshot, starts no pin check and appends nothing (the fake runner's calls and the log position compared); a refused close likewise. | A refusal after the snapshot. |
| Release (ruling 4): from logs the slice F build wrote, at format 4 and at 5, a session awaiting close refuses `close --finished` with `CheckRequired`, then runs after `tl check`; a session awaiting correction runs `correct` with no check, then its review asks for `tl check`; a log holding a slice F `Passed` on the current tree passes; status and the session line are otherwise unchanged. | A marker or migration. |
| The property (design section 8.2): over generated sequences of implements, reviews, changes, checks of every outcome, waivers, back-ups and retries, `allowed` admits `review` exactly when a reference written in the test (P2) finds a completed check or waiver on the current tree, and `close --finished` exactly when P1's check clause also holds; a check of tree A never satisfies tree B (P4). Coverage requires every outcome, a waiver, a restore to a checked tree and two trees. | The last check of any tree. |
| The brief (ruling 5), literal: a passing and a failing command; 120 lines with a final newline in full, 121 cut to 120; a line past 8,192 bytes cut at the start on a character boundary; non-UTF-8 bytes and a NUL as U+FFFD; a backtick run longer than three; `Skipped` and `NotStarted` without a tail; a waiver's note; no section with nothing satisfying; a since-last and a Codex gate brief hold it; the task review brief does not; a section past the budget turns patches into pointers first. | A tail re-read per line; a raw NUL; a section for a `NotRun`. |
| Output files (ruling 6), through Program: a changed file refuses `CheckOutputChanged`, a missing one fails `CheckOutputUnreadable`, both before batch I. | A brief from an altered file. |
| Close (ruling 7): literal JSON with a `Passed` check, a `Failed` check and a waiver, key order as stated; no `check` key without `checks`. | A second JSON document; the check of another tree. |
| Next (ruling 8): `check` listed in its place; allowed before a check, `AlreadyChecked` after, `ChecksNotConfigured` without a block; `review` and `close --finished` refused with `CheckRequired` until a check stands and allowed after; at each prefix of the gate rows above, `next`'s verdict equals the command's. | `next` and the command disagreeing. |
| *Guard:* tarlatan's block of ruling 11, with a placeholder path, decodes under slice F's decoder with `stopOnFailure` on `check` only. | A silent default. |
| C1 (ruling 14): the marker after a line of three backticks whose info string holds a backtick is found; a `>` line inside an open top-level fence does not close it; every case of the scanner's existing tests still holds. | The hand-written fence rules kept beside the parser. |
| C2: a check appended between status's two reads is never paired with the earlier current tree (session and checks read at one log position). | A reread of checks alone. |
| C3: `--follow` over an unfinished line growing in several writes reads each byte once and prints each completed line once. | A rescan from the line's start. |
| C4 (coordinator runs it): `cli-check-c8` probes cleanup at the export, and `tl` killed after `CheckEnded`, before cleanup, leaves no export behind on the next command. | A probe that passes with cleanup removed. |
| C5: `check` and `check waive` refuse `CurrentTreeUnknown` with no kept tree; a waive prints exactly its stdout; the production wiring passes `--follow` and the reread (each test fails when that argument is dropped). | Tests of the callee alone. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above and their tests, slice F's check modules
   and tests, and dogfood-23's gate tests
   (`test/features/command-gate-review.test.ts`,
   `command-gate-close.test.ts`, `test/program/review-gate-flow.test.ts`).
3. Test-first (rulings 9 and 10). Run `bun run docs` and `bun run
   check`. Put new cases in new focused test files; the 250-line limit
   applies to tests too. `src/domain/session-state.ts` and
   `src/format/review-incomplete.ts` are at 250 lines and the
   matrix at 249: add nothing to the first, let C1 shrink the
   second, and split the matrix.
4. Documentation: the Features README (the gate and the log phase), the
   Format README (the section), the Program README (review's and
   close's steps, close's output, `next`), the Facade README (close's
   and `next`'s output), `docs/how-it-works.md` (a section on the gates,
   with a `checks` block whose path is a placeholder), and the
   CHANGELOG under "Unreleased".
5. The coordinator, after implement (outside the sandbox, each step
   returned as a ruling): the full suite and the base and mutation runs
   (rulings 9, 10); with the owner's OK, the ruling 11 block added to
   `~/.config/tarlatan/tarlatan.json`, which the slice F build reads and
   does not gate on; one `tl check` of this session's tree as the switch's
   dry run, compared with `check.sh` on the same tree; the block amended
   until both agree, for the owner's ruling.
6. The coordinator, after the session lands (the plan's switch): from
   dogfood-28 on, `tl check` in place of `check.sh`; the standing
   one-line test fix recorded with `tl change --by coordinator --note`,
   then `tl check` on the new tree; the assisted-cycle plan's practice
   and the coordinator's notes (the standing rule, which still names
   `ruling add`) updated; `check.sh` kept, unused, for a waived tree;
   the roadmap's "After slice G" items (the Seatbelt check profile, the
   read-only drift probe) recorded; `bun run comments -- --rev <base>`,
   the doc sweep and the prose review.

### Rules

- Do not delete, skip or loosen any existing test or assertion, and do
  not rewrite an existing test file: add new files. List each existing
  test you changed and why. Expected: slice F's "No gate yet" test
  inverted (ruling 10); the `CommandChecks` literals gain the check
  facts with no block configured (`test/features/command-fixtures.ts`,
  `command-restore-fixtures.ts`, `command-back-up.test.ts`,
  `command-drift-unknown.test.ts`, `command-drift-change.test.ts`,
  `test/program/next-verdicts-fixtures.ts`); the candidate lists in
  `test/features/next-candidates.test.ts:69` and `:82` gain `check`;
  `next` literals that list every line, if any (`rg` for them), gain
  it. Unchanged: the brief literals (`test/format/brief.test.ts`,
  `brief-review.test.ts`), close's literals
  (`test/program/close-post-review-changes.test.ts`,
  `test/facade/close-post-review-cli.test.ts`), status's, and the
  golden event fixtures.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts (`tools/prose/check.sh` included),
  `package.json`, `bun.lock` or CI (C1's parser is added by the
  coordinator before implement, ruling 14).
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run is theirs and allowed. Do not
  start `claude`, `codex` or `tl`; never read or print a credential; do
  not touch `~/.config/tarlatan/`.
- Bash runs only `bun run docs`, `bun run check` and `rg` (ruling 9).
  Read and edit files in the worktree with Read, Edit and Write; a Bash
  refusal of such an action means use those tools. A refusal of the
  effect itself (a path outside the worktree, a protected path, a
  denied command's purpose) is a stop: quote it and stop. Do not delete
  files; list any file to delete in the handoff.

### Done when

- Every fact in the table has its test, written before its code, and
  the handoff marks each as new behavior or regression guard.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
