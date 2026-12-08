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

Reviewed by `tl task review` (mxerw7il-fkrdf2, changes requested:
seven majors, one minor). This revision answers F1 to F8; the owner
ruled on F1, F2's waiver verdict, F4's bounds and wording, and the
contracts marked *owner* (2026-12-08).

The prepared base (F1 of the review's section 1): `package.json`,
`bun.lock`, `node_modules` and `docs/dependency-intake.md` already hold
markdown-it 14.3.3 and `@types/markdown-it` 14.2.0. The implementer
installs nothing; if a fresh worktree lacks them, stop and say so.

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

Rulings marked *owner* change behavior a user sees and were confirmed
by the owner on 2026-12-08; the rest are the coordinator's, from the
design and the existing precedents.

1. **The gate** (design section 5). A Features rule, `onCheckedTree`,
   refuses `CheckRequired { tree }` (*owner*) when `checks` is
   configured, a session is open with a known current tree, and the
   log holds, for that session and that tree, no
   `CheckEnded` with `Passed` or `Failed` and no `CheckWaived`.
   `NotRun`, an interrupted check and a check in progress do not count;
   a check or waiver of another tree or session never counts (P4). It
   judges nothing with no session or no current tree, where the state
   rule or `CurrentTreeUnknown` refuses. It joins `review`'s row (every
   kind of review, the owed gate included) after `departure(review)`,
   and `close --finished`'s after `closeGate(close)`; `--waive` (a quota
   waiver) and `--without-gate --note` (the gate review's waiver) do not
   skip it; `tl check waive` is the one way past. The matrix is at 249
   lines: move rows into a module of their own as needed. A
   non-finished close (`--abandoned`, `--interrupted`, `--unconverged`)
   is never gated. With `checks` removed from the configuration, no
   gate, no brief section and no close key, whatever the log holds.
   The design's live `Drift` case starts on a tree that already has a
   satisfying check: on an unchecked tree the log phase refuses
   `CheckRequired` before any edit is observed, by design.
2. **From the log alone** (F5 of dogfood-26's review, the lock scope).
   The gate reads the log and the configuration only, so it joins
   `logRefusals` for `Review` (after `departureRefusals`) and
   `SessionClose` (after `closeGate`). A refusal comes, under the lock
   the command already takes, before the ledger's settle step, any
   process listing, pin check or snapshot, and stages and appends
   nothing. *Owner*
   (F1 of the task review): `CheckRequired` joins `keepsArmedWaiver`
   (`src/features/command-refusals-gate.ts:83`), as `Drift` and the departure
   refusals did (ruling 21), so an armed quota waiver stays armed and
   the refusal appends no `WaiverExpired`; the review after `tl check`
   uses it. A `CommandRefused` that holds `CheckRequired` beside
   another reason keeps the waiver, since `unlessDrift` expires it only
   when no reason keeps it. The README's step 1 lists
   (`src/program/README.md:43`, handoff.ts's module comment) name it.
3. **The facts** (dogfood-14 owner ruling 2: `next`'s verdict is
   exactly `allowed`; F2 of the task review). The `checks` setting
   reaches the rules through `SessionSettings`
   (`src/program/session-context.ts`) and `StatusContext`, from the one
   configuration read production already makes; `harnessSettings`
   (`test/program/session-harness-git.ts:127`) gains it with no block.
   `CommandChecks` gains the check facts: whether `checks` is
   configured, the session's checks and waivers from the log, and, for
   `check` and `check waive` only, the process listing's whole result
   (the live checks of every session, or unreadable). Slice F's
   `runRefusals` and `waiveRefusals` become rules in the `RunCheck` and
   `WaiveCheck` rows, and so does `ProcessListingUnreadable`, so
   `allowed` alone decides those commands and slice F's Program
   admission (`src/program/check-admission.ts`) reports each refusal
   once. The order stays slice F's: the log-phase refusals first (a log
   refusal still takes no listing), then the listing's. Review and close
   take no listing. `presumedChecks` carries the real check facts, as it
   carries the owner's real `--attest`. `next` judges with what status
   observed (the log, the configuration, slice F's listing) and presumes
   what it never observes as today: the lock, `--attest`, the snapshot,
   `Drift` and file reads. Its verdict equals the command's admission on
   those facts, which is what the parity test compares.
4. **Sessions open at the release** (design section 5). No marker, no
   migration, no event and no format change in this slice. A check or
   waiver the slice F build recorded counts. A session awaiting
   correction corrects as before; its next review asks for `tl check`.
   A refused command leaves the store's version where it was; the first
   check appended promotes a format-4 store to 5, as slice F does.
5. **"Checks on this tree"** (design section 6; *owner*: the bounds
   and wording, F4 of the task review). Every session review brief
   (whole and since-last, either client, the gate included; not the
   task review) gains the section after "Logged changes since the last
   review" and before the handoff, when `checks` is configured and a
   completed check or waiver stands on the reviewed tree (status's
   `satisfied` rule); otherwise no section, so a target without
   `checks`, or with it removed, sees today's brief. For a check: the
   lead "Tarlatan ran these commands on a fresh export of this tree;
   their endings are recorded, not claimed. Report each command that
   did not exit 0 (a nonzero exit, `TimedOut`, `Signaled`, `NotStarted`
   or `Lost`) as a finding unless a ruling covers it; `Skipped` means
   an earlier command stopped the check.", then per entry in order its
   name, its argv as recorded (not as configured now), ending and
   duration. For an entry with an output file: the tail, chosen from
   the file's bytes (the archived bytes, not the rendered text): at
   most the last 120 lines (named constant; a final newline ends the
   last line and adds none) and at most the last 8,192 bytes (named
   constant), cut at the start on a UTF-8 character boundary, under the
   line "(earlier output omitted)" when cut. The tail is then decoded
   leniently (each invalid sequence becomes U+FFFD) and each NUL
   becomes U+FFFD, since a NUL cannot pass in an argument (the
   dogfood-25 gate's F1); replacement can make the rendered tail longer
   than 8,192 bytes, and `fittedBrief` bounds the whole. An empty output
   shows "(no output)". `Skipped` and `NotStarted` show the ending only.
   Each tail sits in a fence longer than any backtick run in it, as
   `brief-patch.ts` does. For a waiver: "The owner waived the check of
   this tree." and its note (a waiver can follow a check whose setup
   failed or was interrupted, so the brief does not say no command
   ran). The section is in its own module (`brief.ts` is 240 lines);
   Format reads no file. It counts as fixed text in `fittedBrief`;
   patches become pointers first, and `BriefTooLarge` stands as today.
6. **Output files** (as dogfood-25 ruling 14; *owner*). Program reads
   each output file the section shows, once: the digest and the tail
   come from the same bytes. A file whose SHA-256 differs from
   `outputDigest` (any byte, the omitted prefix included) refuses the
   review with `CheckOutputChanged { opId, index, path }`; a missing
   file refuses it with `CheckOutputUnreadable { opId, index, path }`;
   both are refusals that expire armed waivers, as
   `FindingsFileUnreadable` is (`src/program/session-errors.ts:157`).
   Any other read failure fails with `StateFileFailed`, which keeps
   waivers armed, as the README's precedent for recorded files has it.
   A `CheckCommandRecorded` with an output path and no digest (the
   schema decodes one) is treated as unreadable: `CheckOutputUnreadable`.
   All stop before batch I. `attempt-stops.ts` classifies each.
7. **Close** (design section 5; *owner*). `FinishedClose`
   gains `check`, right after `attests`: the completed check or waiver
   on the final tree, encoded as status encodes `satisfied` (a
   `ShownCheck` with each entry's name, argv, ending and duration, or a
   `ShownWaiver`); absent when there is none or `checks` is not
   configured, so a close without `checks` prints today's bytes. No
   event changes.
8. **Next** (design section 6; *owner*: the place, that it is always
   listed, and the verdict after a waiver). `nextCandidates` lists
   `check` (`RunCheck` without `--again`) between `implement` and
   `review`, judged by `allowed` like every line: refused with
   `ChecksNotConfigured` where no block is configured, `AlreadyChecked`
   once a check completed, and allowed on a waived tree with no
   completed check (slice F's admission, unchanged: the owner may check
   a waived tree once its blocker is fixed). Listing it always departs
   from the design's conditional suggestion on purpose; the owner chose
   it. It lists neither `check --again` nor `check waive`; the owner
   acts for exceptions. `checksFor` takes the facts from what `status`
   read (slice F's listing included); `next` writes nothing.
9. **Who runs what** (as dogfood-26 ruling 12). The implementer writes
   every test and runs only `bun run docs`, `bun run check` (whose own
   git calls are allowed) and `rg`. The coordinator runs, outside the
   sandbox, the full suite, the tests that spawn `tl` or real git, the
   base run and the mutation runs, and returns each as a ruling (F6 of
   the task review). The base run: the session's new and changed test
   files copied onto a scratch export of the base commit (fd84f9e) with
   its `node_modules`, each file run alone; every fact marked new
   behavior must fail there (a missing export or type counts, recorded
   per fact), and every regression guard must pass. The mutation runs:
   for each counterexample the table names, the defect restored in an
   isolated copy of the session's tree, and the named test must fail.
   The handoff names, per fact, the test and the mutation that
   witnesses it.
10. **Test-first; prose; existing tests** (as dogfood-26 ruling 13).
    No existing test file may lose a test or an assertion; new cases go
    in new files. The one exception is slice F's "No gate yet" test
    (`noGateYet`, `test/facade/cli-check.test.ts:94`, and its
    `it` at `:123`), which this slice inverts: its assertions become the
    gate's, listed in the handoff. Surgical updates that keep every
    assertion are allowed where `CommandChecks` or `SessionSettings` is
    built literally, in the candidate lists and text goldens of `next`,
    in `cli-check-c8`'s cleanup probe (C4), and in the existing reread
    test if C2 changes the helper's interface (Rules lists each).
11. **The switch** (plan, slice G step 4; coordinator's work, not the
    implementer's; *owner*: the block). Tarlatan's
    configuration gains: `setup` `cp -cR <owner checkout>/node_modules .`
    (300 s); `docs` `bun run docs` (600 s); `check` `bun run check`
    (900 s, `stopOnFailure`); `test` `bun run test` (1,800 s). Unlike
    `check.sh`, which stops on any failure, a failing `docs` does not
    stop `check` and `test`. The export has no git directory, and the
    prose gate lists files with `git ls-files`
    (`tools/prose/check.sh:13`, also run by `test/lint/prose.test.ts`'s
    whole-repository case), so `check` and `test` would fail there;
    TypeDoc's source links (`typedoc.json`, warnings as errors) may too.
    *Owner*: the block below, subject to the dry run. The plan: `setup`
    runs `sh -c 'cp -cR <path>/node_modules . && git init -q'`, which
    changes no gate (in a fresh repository `ls-files --others
    --exclude-standard` lists the snapshot's coverage). The
    alternative, a prose gate that falls back to `find`, changes a check
    script and needs its own ruling; it is taken only if the dry run in
    Steps shows `git init` does not make the two agree. Agreement (F5 of
    the task review) means: each command's recorded ending equals
    `check.sh`'s result for the same step (not `tl check`'s exit, which
    is 0 for a recorded `Failed` or `NotRun`); the prose gate's file
    list in the export equals its list in the owner checkout (a fresh
    repository has no tracked files, so an ignored path that the
    checkout tracks would drop out); TypeDoc passes with no source-link
    warning; and a dry run with `docs` made to fail shows `check` and
    `test` still running. Any difference goes to the owner with the
    evidence before the block is kept.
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
    - C2 (third gate F1; F3 of the task review): status's liveness
      reread can pair a newer check with the older current tree. The
      log position status adopts flows through everything it returns:
      the folded state, `StatusObserved.events`, the session line, the
      awaited review and the check facts, so `next` judges one position.
    - C3 (third gate F2): `--follow` rescans and copies the whole
      unfinished line on each poll. Scan and keep only the new bytes;
      the scan work, not only the read offset, is what the test counts.
    - C4 (third gate F3): `cli-check-c8` probes cleanup at the export,
      with an export-time probe, and kills `tl` at a deterministic pause
      after `CheckEnded` is committed and before the export is removed,
      proving the export exists at that point; recovery is an admitted
      `check --again`. The existing injected capabilities give the
      pause; no new subprocess entry point (the plan reserves process
      gates for the owner). A test that spawns `tl`, so the coordinator
      runs it (ruling 9).
    - C5 (third gate F4 and review 7's R9): tests for
      `CurrentTreeUnknown` on `check` and `check waive`; for a
      successful waive's exact stdout; that
      `src/program/production-check.ts:79` passes `--follow` to
      `followerOf` (`src/program/check-follow.ts:96`); and that
      `src/program/status-fields.ts:81` passes the reread to
      `stateWithRereadChecks` (`src/program/status-check-state.ts:66`).

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The gate (ruling 1), through Program with real snapshots and `checks` configured: `review_pass, hand_edit, change, close --finished`, with the review gate standing (or its valid `--without-gate --note`), refuses exactly `CheckRequired` naming the changed tree, appending nothing; with `check` before the close it passes; `review_changes, overrule, hand_edit, change, re-review`, with the earlier review's tree checked and asserted, refuses, and passes after `check`; a first review after `implement` refuses, and passes after `check` and after `check waive`. | A gate keyed on any check in the session; a close refused by `GateReviewOwed` instead. |
| What counts (ruling 1): `Failed` passes; `NotRun`, an interrupted check, a check in progress, a check of the previous tree, another session's check of this tree, a waiver of another tree and a waiver of another session each refuse; a `NotRun` after an earlier `Passed` on the same tree still passes; a back-up and a retry to a checked tree pass with no new check, each reaching a named eligible review or close; a configuration changed after the check still passes. | `NotRun` counted; the latest record taken over the satisfying one; a check keyed on the op, not the tree. |
| No skip (ruling 1): under a quota hold, `review --waive` refuses `CheckRequired`; with a gate owed, `close --finished --without-gate --note` refuses exactly `CheckRequired`; an owed gate review after `tl change` to a new unchecked tree refuses, and runs after that tree is checked. *Guard:* the owed gate review after a passing since-last review on an unchanged, checked tree runs with no new check. | `--waive` or `--without-gate` passing the gate; a gate wired only to ordinary reviews; a check demanded per review. |
| *Guard:* no `checks` configured, with and without checks in the log (the block removed after a check): `review` and `close --finished` run as today, their rule lists and briefs are unchanged, and the close prints today's bytes exactly; a configured, unchecked session closes `--abandoned`, `--interrupted` and `--unconverged`. | A gate or section wired without configuration; a log gate on every `SessionClose`. |
| Log phase (ruling 2): with a quota waiver already armed, a refused review stages nothing, settles no ledger, takes no listing, snapshot or pin check, appends nothing (no `WaiverExpired`) and leaves the waiver armed, judged under the held lock (the fake runner's calls, the ledger, the log position and the armed waiver compared); the next review after `check` uses the waiver; a refused close likewise appends nothing. `CheckRequired` beside another reason keeps it (`unlessDrift`). | A refusal after the settle step or the snapshot; a `WaiverExpired` for the gate. |
| Release (ruling 4), from two fixture logs: one written at store version 4 with only the events a pre-format-5 build appends (no `PolicyRecorded`, `ReviewScoped` or `ClientChosen`), one written by the slice F build at 5. A session awaiting close refuses `close --finished` with `CheckRequired`, with the store's version and log position unchanged, then runs after `tl check` (the version-4 store promoted to 5 by the check's first append); a session awaiting correction runs `correct` with no check, then its review asks for `tl check`; a log holding a slice F `Passed` on the current tree passes; status and the session line are otherwise unchanged. | A marker or migration; a silent promotion on refusal. |
| The property (design section 8.2): over generated sequences of implements, reviews, changes, checks of every outcome, waivers, back-ups and retries, at the prefixes where every other rule admits the command, `allowed` admits `review` exactly when a reference written in the test (P2) finds a completed check or waiver on the current tree, and `close --finished` exactly when P1's check clause also holds; elsewhere, `CheckRequired` is among the reasons exactly when the reference finds none. A check of tree A never satisfies tree B (P4). Coverage requires every outcome, a waiver, a restore to a checked tree and two trees. Separate mutation witnesses: the review gate dropped, the close gate dropped, `NotRun` accepted, the tree ignored, the session ignored. | The last check of any tree; a gate on one command only. |
| The brief (ruling 5), literal, the whole section asserted: a passing and a failing command; an empty output; 120 lines with a final newline in full, 121 cut to 120; a last line with no final newline; a tail past 8,192 archived bytes cut at the start on a character boundary, with a replacement at the cut; non-UTF-8 bytes and a NUL as U+FFFD; a backtick run longer than three; `Skipped` and `NotStarted` without a tail; the recorded argv after the configuration changed; a waiver's line and note; no section with nothing satisfying; a since-last and a Codex gate brief hold it; the task review brief does not; a brief past the budget rescued by turning patches into pointers, and one still too large with every patch a pointer (`BriefTooLarge`); each output file read once (reads counted). | A tail re-read per line; a raw NUL; a section for a `NotRun`; the configured argv. |
| Output files (ruling 6), through Program, with a waiver armed: a changed file (only the omitted prefix changed) refuses `CheckOutputChanged`, a missing one and one recorded with no digest refuse `CheckOutputUnreadable`, each with its exact fields, before batch I, expiring the waiver; a read error other than absence fails `StateFileFailed` and keeps it. | A brief from an altered file; a digest over the shown tail alone. |
| Close (ruling 7): literal JSON with a `Passed` check, a `Failed` check and a waiver, key order as stated, each with competing evidence on another tree and a later `NotRun` on the final tree; no `check` key without `checks`. | A second JSON document; the check of another tree; the latest record on the tree. |
| Next (ruling 8): `check` listed in its place; allowed before a check, `AlreadyChecked` after, allowed on a waived tree, `ChecksNotConfigured` without a block, refused with the listing's reason for a live check and an unreadable listing, and with the held restore; `review` and `close --finished`, where otherwise eligible, refused with `CheckRequired` until a check stands and allowed after; an owed gate's exact eligibility; at each prefix of the gate rows above, `next`'s verdict equals the command's on the facts `next` observes. Direct `allowed` tests for `RunCheck` and `WaiveCheck`. | `next` and the command disagreeing; admission duplicated in Program. |
| *Guard:* tarlatan's block of ruling 11, with a placeholder path, decodes under slice F's decoder to the whole expected value: order, argv, timeouts and every boolean. | A silent default; a copy-only setup. |
| C1 (ruling 14): the marker after a line of three backticks whose info string holds a backtick is found; a `>` line inside an open top-level fence does not close it; a marker in indented code is not found; the last eligible marker outside a quote is the one read; every case of the scanner's existing tests still holds. The review checks that no hand-written fence rule remains. | The hand-written fence rules kept beside the parser. |
| C2 (ruling 14): through the production reread, with a stale holder that makes status adopt the second read and a current tree changed between the reads, status and `next` report the later tree, its check evidence, its line and a `next` verdict that depends on both. | A reread of checks alone; the events returned from the first read. |
| C3: `--follow` over an unfinished line growing in several writes scans each byte once (scan work counted apart from descriptor reads) and prints each completed line once. | A rescan or copy from the line's start. |
| C4 (coordinator runs it): the export-time probe sees no earlier export; `tl` killed at the pause after the committed `CheckEnded`, with the export proven present, leaves it for the next admitted `check --again` to clean. | A probe that passes with cleanup removed; a marker run after export. |
| C5: in otherwise eligible states, `check` and `check waive` refuse exactly `CurrentTreeUnknown` with no kept tree, leaving the log position unchanged; a waive prints exactly its stdout; through the production entry points, `--follow` passed as both `true` and `false` reaches `followerOf`, and the reread reaches `stateWithRereadChecks` (each test fails when that argument is dropped or hard-coded). | Tests of the callee alone; `follow` hard-coded. |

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
   `src/format/review-incomplete.ts` are at 250 lines, and the
   matrix, `src/program/attempt.ts` and `src/program/attempt-stops.ts`
   at 249, `src/program/review-prepared.ts` at 248: add nothing to the
   first, let C1 shrink the second, and split the others as needed.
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
   dry run, compared with `check.sh` on the same tree as ruling 11
   defines agreement, plus the docs-failure run; the block amended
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
  the eight text goldens under `test/fixtures/next/` gain its line
  (`state-missing.txt` too, used by the CLI no-write guards in
  `test/facade/next.test.ts:119`; `held-back-up.txt` with the actual
  combined refusal list); `test/program/next-verdicts-fixtures.ts:75`
  supplies the observed check facts; `harnessSettings`
  (`test/program/session-harness-git.ts:127`) gains the `checks`
  setting with no block; `test/facade/cli-check-c8.test.ts:203`'s
  probe moves to export time (C4) keeping its assertions; and
  `test/program/status-check-new-holder.test.ts:58` keeps its
  assertions if C2 changes the reread's interface. Unchanged: the
  brief literals (`test/format/brief.test.ts`, `brief-review.test.ts`),
  close's literals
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
