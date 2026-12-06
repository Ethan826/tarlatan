# The shared session record: implementation plan (v0.3.0)

> **For agentic workers:** each slice runs as one tarlatan dogfood cycle.
> The coordinator drafts the slice's task file from this plan, `tl task
> review` reviews it, the owner confirms its rulings, and `tl` runs
> implement, the owner's check, and review and correct. Everything a
> task cites lies inside the worktree.

**Goal:** every edit made between steps is logged with `tl change`, an
unlogged one is refused as drift, `correct` and `close --finished`
accept the reviewed tree plus logged changes, and `tl check` runs the
target's configured checks on a fresh export of the current tree, with
`review` and `close --finished` requiring a check (or a waiver) on the
tree they act on.

**Architecture:** the current tree is a computed field of the session
fold (Features); drift is a Features rule fed by the snapshot Program
already takes; `ChangeRecorded` and the check events are format-5
events (Domain); `tl check` is a Program flow modeled on `task review`,
running each command through Runtime's existing `runTestGroup`; the
accepted set replaces `onReviewedTree` in `command-rules-review.ts`.

**Renumbered (owner, 2026-12-06):** client selection
(`2026-12-06-client-selection-plan.md`) runs first as dogfood-23 and
-24, so slices E, F and G below run as dogfood-25, -26 and -27, and
dogfood-22's carried findings move to client selection's slice 1.

**Spec:** [the design](2026-12-05-shared-session-record-design.md),
approved by the owner on 2026-12-05 with its builder check and
adversarial review folded in; open items C6 and C9 settled after
approval (02945d9).

## Global constraints

- Decision-core layering, Effect v4, TSDoc on every export, no casts or
  lint-disable comments; readable-functional-code's limits (250-line
  modules, 80 columns, declaration budgets), enforced by `bun run
  check` (AGENTS.md).
- Log format levels: `ChangeRecorded`, `CheckIntended`,
  `CheckCommandRecorded`, `CheckEnded` and `CheckWaived` need format 5
  (`sessionRecordFormat`); `knownLogVersion` becomes 5; no earlier
  event's format changes; v0.3.0 builds before slice D refuse a log at 5
  (`decideStoreVersion` gives `StoreNewer`, failing as
  `StoreVersionNewer`).
- Printed results: on success, stdout holds exactly one JSON document;
  on a failure or a usage error stdout is empty, the failure on stderr
  with exit 1 and a usage error with exit 2 (the plumbing plan's rule).
- The process gate: no new process module. Check commands run through
  `runTestGroup` (`src/runtime/test-group.ts`); export and diff through
  the existing git runner. A task that needs a gate entry names it for
  the owner's ruling (dogfood-21 lesson).
- `status` and `next` create and write nothing (`src/program/README.md`,
  status); they take no snapshot and report no drift (design section 3).
- Each slice adds its CHANGELOG lines under "Unreleased" and updates
  `src/facade/README.md`, `src/features/README.md`,
  `src/program/README.md` and `docs/how-it-works.md` where they describe
  what changed.
- After a restructuring inside a slice, `bun run comments -- --rev
  <slice base>` lists no comment lost without a reason.

## Provenance

- Tree identity and kept refs: git tree objects and the existing
  snapshot and kept-snapshot code, faithful.
- Export without a git directory: `git read-tree` into a temporary
  index and `git checkout-index -a --prefix`, faithful.
- Change paths and patch: `git diff-tree`, faithful.
- Timed command runs: `tl-test`'s process-group holder, one combined
  output file, faithful reuse.
- Current tree, drift, the accepted set and the check gates: invented;
  approved by the owner with the design (2026-12-05); evidence: the
  design's adversarial review, oracle version 2
  (`research/model/shared-session-record-oracle.py`: 0 unsound, 0
  incomplete, 0 P6 at length 9 over 43,614 judged closes and corrects;
  mutants caught), the independent review's nine findings fixed, and
  C6's induction.

## Review Focus

- A hand edit that adds an untracked, unignored file, deletes a tracked
  one, or only sets an executable bit: drift names the path; `tl
  change` records it with status added, deleted or mode changed (slice
  D: one test per kind).
- A `--note` holding a newline, a NUL or nothing but spaces: refused
  with a usage error, nothing appended (slice D).
- A check command that leaves a background child behind, or prints
  past the holder's output size, or prints bytes that are not UTF-8:
  the group is ended at the time limit, the output file is published
  byte for byte, and the brief's tail is decoded leniently (slices F
  and G).
- A `tl check` started while an earlier check's holder group outlived
  its `tl` (SIGKILL): `CheckStillRunning` naming the group; once it is
  gone, `NotRun(Interrupted)` and the leftover directory removed (slice
  F, the design's C8, with real processes).
- An open session from before the release, mid-correction, when the
  release lands: its next `review` or `close --finished` asks for `tl
  check`, and nothing else about it changes (slice G).

The adversarial review's examples, each pinned to a slice's tests:

- `review_pass, hand_edit, change, check, close` passes (equality
  would refuse): slice E.
- `review_pass, back-up to the review, close` passes (the first draft
  would refuse): slice E.
- `review_changes, hand_edit, change, correct_ratelimited, back-up to
  the review` restores the correction's start, keeping the change (P6;
  its mutant shows 167 violations): slice E, with C9's property test.
- `review_changes, overrule, hand_edit, change, check, re-review`
  passes: slice E.
- `impl, hand_edit, review`: refused as drift: slice D (`impl,
  hand_edit, check` is slice F's, amended after dogfood-22's task
  review).
- `review_pass, hand_edit, change, close` without a new check: refused
  by the check gate: slice G.
- The accepted-set rule's refusal, reached only by a hand-built log
  (C6): slice E.

## Before slice D (coordinator, outside a session)

- Oracle: add P5 by provenance (a `correct` never runs while the
  current tree came from a usable correct with no review since) with
  its mutant, and record the run in the design's Oracle section.
- Refresh the supervisor worktree's `node_modules` if `package.json`
  or `bun.lock` changed.

## Slice D (dogfood-22): the current tree, drift and `tl change`

1. **Format 5.** `sessionRecordFormat` 5, `knownLogVersion` 5,
   `ChangeRecorded { sessionId, opId, by, note, from, to, paths,
   patchFile, patchDigest }` with `by` one of `owner`, `coordinator`
   and each path's status `Added`, `Modified`, `Deleted`,
   `TypeChanged` or `ModeChanged`. Tests: the event raises a log at 4
   to 5 in its own transaction; the dogfood-21 build's decoder refuses
   it.
2. **The current tree** (design section 1). `currentTree:
   Option<Revision>` on the fold's open-session facts, defined in
   `OpenNoAttempt` and usable `AwaitingHandoff`, from `KeptAtOpen`, a
   usable attempt's `KeptAtEnd`, a `ChangeRecorded`'s `to`, or a
   completed restore's tree; none when the tree that would be current
   was not kept. `KeptPoint` gains a change kind. Tests: a reference
   fold written in the test against the fold over generated event
   sequences (fast-check); an attempt with no kept end gives none.
3. **Drift.** A Features rule `onCurrentTree` refusing with `Drift {
   current, found, paths }` (at most 50 paths and the count beyond) or
   `CurrentTreeUnknown`, added to `implement`, `correct`, `review` and
   `close --finished`, and to `back-up` in `OpenNoAttempt` and usable
   `AwaitingHandoff` only. The paths come from `git diff-tree` in
   Program. Tests: each command refused with a tracked hand edit; `back-up`
   after a rate-limited correction not refused; `retry` never refused.
4. **`tl change --by <who> --note <reason>`.** States, refusals
   (`NothingChanged`, `CurrentTreeUnknown`, a moved HEAD, a failed raw
   check, an unusable or rejected attempt) and the run of design
   section 2: snapshot, keep the ref, diff, publish the patch, append.
   Stdout `ChangeLogged { opId, from, to, paths }`. It never opens the
   shared ledger (owner ruling F18, 2026-12-05). Tests: the Review Focus kinds;
   a change before the first step then `implement` runs; a change after
   a usable implement then `review` runs.
5. **Status.** The current tree and the session's changes. No drift
   (Global constraints).

## Slice E (dogfood-23): the accepted set, the back-up to a step's start, logged changes shown

1. **`onAcceptedTree`** (design section 5) replaces `onReviewedTree` for
   `correct`, `close --finished` and re-review (`reviewSnapshot`).
   `ReviewChecked` keeps its meaning when the trees are equal; with
   post-review changes it records the current tree beside the reviewed
   one (the task decides between a field and a sibling event). Tests:
   the adversarial examples pinned to slice E above; the rule's
   refusal from a hand-built log (C6).
2. **The back-up to the step before an attempt** restores that
   attempt's `KeptAtStart` when the target is the last attempt's
   parent; with no change logged the tree is the same as today. Status's
   `rateLimited` names the same target. Tests: the P6 example; C9's
   property test (generated sequences: after an unusable attempt, the
   back-up to its parent restores its start); today's back-up tests
   unchanged.
3. **Briefs and close.** The review brief's "Logged changes since the
   last review" (since open for a first review) and the correction
   brief's post-review changes: `by`, `note`, paths, the patch inline up
   to 400 lines, else the paths and a pointer to the record. `close
   --finished` prints each post-review change beside the attestation.
   Tests: a brief with one small and one oversized change; close's
   output.

## Slice F (dogfood-24): `tl check`

1. **Configuration.** The `checks` block (design section 4) in the
   target configuration: optional `setup`, at least one command, unique
   member names, `timeoutSeconds` required, `stopOnFailure` default
   false; not in the binding. Tests: decoding and each refusal.
2. **Events.** `CheckIntended { sessionId, opId, tree, setup, commands,
   again }`, `CheckCommandRecorded { opId, index, name, argv, ending,
   durationMs, outputFile, outputDigest }` with `ending` one of
   `Exited`, `TimedOut`, `Signaled`, `NotStarted`, `Skipped`,
   `CheckEnded { opId, outcome }` with `Passed`, `Failed`, `NotRun`,
   and `CheckWaived { sessionId, opId, tree, note }`; `LauncherRecorded`
   in the intent's batch. Tests: the outcome from endings, per the
   design's three rules.
3. **The run.** Admission (usable `AwaitingHandoff`, no drift,
   `AlreadyChecked` unless `--again`, `CheckStillRunning` by `await`'s
   liveness rule); export to `<state>/checks/<opId>/tree`; setup and
   commands through `runTestGroup` with the environment of design
   section 4; publish each output; end; remove the directory; a
   leftover directory of an interrupted check removed before the next
   export. Tests: a real run in a scratch repository with `true`,
   `false`, a command past its limit and a `stopOnFailure` command; the
   export holds no `.git`; an ignored file in the worktree is absent
   from the export; C8 with real processes (the test SIGKILLs `tl`
   while a command sleeps).
4. **`tl check waive --note`**, `tl await <opId>` on a check, `--follow`
   copying the output to stderr, and status's check in progress and
   latest check on the current tree. Tests: one each.

## Slice G (dogfood-25): the check gates, and the switch from `check.sh`

1. **Gates** (design section 5): with checks configured, `review` and
   `close --finished` need a completed check or a waiver on the current
   tree; `review --waive` does not skip it; no gate without `checks`.
   Tests: the slice G examples above; a session open when the release
   lands (a log written by the slice F build) asks for `tl check`.
2. **Briefs.** The review brief's "Checks on this tree": the commands
   run, each ending and duration, the last 120 lines of output decoded
   leniently, or the waiver's note. Close prints the check beside the
   attestation. Tests: a brief with a passing and a failing command.
3. **Next.** `tl check` when no completed check or waiver is on the
   current tree; `review` or `close --finished` after one.
4. **The switch.** Tarlatan's own configuration gains the `checks`
   block reproducing `check.sh` (`docs`, `check` with `stopOnFailure`,
   `test`) with `node_modules` copied by `setup`. From the next session
   on, the coordinator runs `tl check` in place of `check.sh`, and the
   standing one-line test fix is recorded with `tl change --by
   coordinator` (assisted-cycle plan and memory updated by the
   coordinator).

## After slice G

The roadmap gains the Seatbelt check profile (option 3) and a
read-only drift probe for `status`. Project 3 (authority: the
delegation event, the TTY gate over owner acts including `tl change`
and `tl check waive`) follows; the v0.3.0 changelog section states
that a log moves to 5 on the first `tl change` or `tl check` and cannot
go back.
