# Dogfood-18: task rulings, `session open`'s task-review check, briefs

## Task

Slice 2 of [the `tl task review` plan](2026-12-02-task-review-plan.md),
on [the design](2026-12-02-task-review-design.md) and
[its review](2026-12-02-task-review-design-review.md), with the owner's
rulings of 2026-12-03 recorded in
[the assisted-cycle plan](2026-11-19-assisted-cycle-plan.md) ("Slice 2's
rulings, dogfood-18a, and the first live task review"). Read all four
first; they are inside this worktree. This task was reviewed with `tl task review`
(`task-review.mx8xy7w8-odjf5w`); the owner's answers of 2026-12-04 are
rulings 11 to 14, and to the second review (`task-review.mx8z64so-yp0oup`)
rulings 15 and 16. Where this task's rulings and the design or plan
differ, the task's rulings govern. Slice 1 (dogfood-17) and dogfood-18a are on `main`: `tl task review`, `tl task status`, the log
format levels, the worktree observation.

After this task an owner can record rulings on a task file before any
session (`tl task ruling add`), a re-review of the task sees them,
`session open` copies them into the session and reports, or when
configured requires, a usable review at the task's digest, and every
agent's brief says what a denial means.

### Input domain

Task files anywhere on the owner's disk, named by any spelling of their
path (relative, through links, differing in letter case on a
case-insensitive volume); task reviews of the path at the current digest
or earlier ones, usable or not, incomplete; task rulings of the path,
superseded or not, citing findings or not; an open session or none;
configurations with or without `taskReview`.

### Owner rulings for this task (do not reopen)

The design's rulings 1 to 7 hold. Slice-specific:

1. **`tl task ruling add --task <file> --text <text> [--supersedes <id>] [--settles <opId>:<findingId>]...`**
   (design "The commands"; owner, 2026-12-03, ruling 3). Under the
   project lock. Its rules are exactly: the lock, and no held restore.
   It needs no worktree check, no client pin, no hold check and no
   session state: it is allowed with no session, with one open, and
   with a session awaiting a handoff, and it never touches the session
   (it is not the session's `ruling add`). It runs over its own narrow
   production construction, like `step-ended`'s
   (`src/program/production-exits.ts`): the configuration, the target
   binding's comparison, the project log, the lock and the task-file
   read, and never the shared ledger or git's home, so a ledger that
   cannot be read or a refused git home does not stop it. The task path is
   resolved and read as `task review` resolves and reads it
   (`taskFileOf`'s path resolution and regular-file policy, through
   the reader with no byte cap: give `taskFileOf` the cap as a
   parameter), and must be a regular file. `--text` empty or only
   whitespace is a usage error, as the session's `ruling add` refuses
   it (owner, 2026-12-04); accepted text is kept exactly. Appends one `TaskRulingAdded { rulingId, taskPath, taskSha256,
   text, supersedes, settles }`, format 3, where `taskPath` is the
   resolved path, `taskSha256` the file's current digest, `rulingId`
   `T1`, `T2`, ... per path (a new branded `TaskRulingId`,
   `/^T[1-9][0-9]*$/`), counted over the path's rulings with the same
   case-folded path identity `reviewsOfPath` uses
   (`src/features/task-review.ts`); each ruling keeps the spelling it
   was recorded with. Refused, appending nothing:
   `--supersedes` naming no ruling of the path, or one already
   superseded; a `--settles` id whose review is not a recorded
   `TaskReviewRecorded` of the path (any digest) or whose finding id is
   not among that review's decoded findings, or a reference that does
   not parse as `<opId>:<findingId>` (split at the first `:`, so a
   finding id may itself hold `:`). `settles` is a list of qualified
   ids, each recorded once at its first position (`F2, F1, F2` records
   `F2, F1`). The CLI refuses a missing `--task` or `--text`, a repeated
   `--task`, `--text` or `--supersedes`, and a `--supersedes` that is
   not a `TaskRulingId`, as usage errors (status 2).
2. **Rulings in force.** A task ruling is in force until a later ruling
   of the same path supersedes it. A finding is settled when a ruling
   in force cites it in `settles`.
3. **The task-review brief** lists, in a section after "Include files"
   and before "If something is denied" (so the existing assertions that
   "Task" is followed directly by "Include files" keep holding), the
   path's rulings in force, each with
   its id, the digest it was made at, the findings it settles and its
   text, under a heading that says they are the owner's and are not to
   be reopened; `None.` when there are none. It labels the include
   files as the drafter's material, to check rather than to trust
   (Pinnule item 20). The brief's NUL and size refusals cover the added
   text.
4. **`session open`** (design "The commands"; owner, 2026-12-03, ruling
   2):
   - resolves and reads the task path as ruling 1 does (today it reads
     `options.taskFile` as given), once: the digest it checks is that
     of the bytes it read, and the copy it publishes is those bytes;
   - copies every task ruling in force for the path into the open
     batch, after `SessionOpened`, as `RulingAdded` events with session
     ids `R1..Rn` in task-ruling order, `supersedes` none (only rulings
     in force are copied), the text as recorded, and a new optional
     field `fromTaskRuling { taskPath, rulingId, taskSha256 }`; a
     `RulingAdded` carrying that field needs format 3 (`formatNeeded`
     becomes field-aware for it), one without it stays at 2, so
     `nextRulingId` and every brief keep working unchanged;
   - appends, in the same batch, `TaskReviewChecked { sessionId,
     taskPath, taskSha256, review, headNow, required, unsettled }`,
     format 3, only when the path has a task review or a task ruling or
     `taskReview.required` is set; otherwise nothing new is appended and
     the log stays at its format. `review` is the latest usable review
     at the session's digest (`TaskReviewRecorded` with `Success`, or
     `ChangesRequested` with decoded findings; design "The commands"; one
     Features predicate that `task status`, `session open` and
     `--settles` all use, replacing `task status`'s outcome-only one),
     with its op id, its recorded HEAD and outcome, or none (when
     several usable reviews share the digest, the one recorded last; an
     incomplete or unusable review never counts, nor one of another
     path with the same bytes); `headNow` is the HEAD the session opens
     on; `unsettled` the qualified ids of that review's findings no
     ruling in force settles, matched by qualified id, never by bare
     finding id;
   - with `taskReview.required` and no usable review at the digest,
     refuses with `TaskNotReviewed { taskPath, taskSha256 }`, exit
     status 1 as every failed command, before session open publishes
     the task copy, keeps a ref or appends (ruling 14: the guarantee
     covers session open's own effects, not the startup that may
     create the state directory or stamp a store first). A usable
     review with unsettled findings, or recorded at another HEAD,
     satisfies it;
   - prints its result on stdout exactly as today (`SessionOpened`),
     byte for byte, and, when it appended `TaskReviewChecked`, the
     check as lines on the command's error output: the review used or
     `no usable review`, the reviewed HEAD and `headNow` only when they
     differ, each unsettled finding's qualified id. When it appended no
     check it prints nothing more. A HEAD change does not make a review
     stale (Pinnule item 19): the design records both and the owner
     judges.
5. **Configuration**: an optional `taskReview: { client, required }`,
   `client` only `codex` (from `Clients`, not a retyped string), `required`
   a boolean, both keys required when `taskReview` is present; absent
   means Codex and not required. The strict decoder refuses any other
   key, at either level, and `null`. It is not bound in the target
   binding (design ruling 2), like the test commands. CHANGELOG: v0.2.x
   refuses a configuration naming it.
6. **Briefs** (design ruling 7; owner, 2026-12-03, ruling 4). The
   implement and correct briefs gain one section after "What to do",
   in this wording:

   > ## Denials
   >
   > Bash runs only the commands named above. Read and edit files inside
   > the working directory with the Read, Edit and Write tools: when Bash
   > refuses such a read or edit, use those tools instead. When the effect
   > itself is refused (a path outside the working directory, a protected
   > path, the purpose of a refused command such as `git commit`), quote
   > the denial in your handoff and stop. A warning that a tool could not
   > write a temporary or cache file, when the command still ran and
   > printed its result, is not a denial: note it and continue. Do not
   > delete files: list each file to delete in your handoff, and the
   > coordinator deletes it.

   The review brief gains the stop half only (a reviewer has no file
   tools to be routed to): a section "If something is denied", just
   before "Your reply", holding the task-review brief's stop rule byte
   for byte (`stopRule`, `src/format/task-review-brief.ts`), moved to
   one exported constant both briefs use, in a new Format module that
   imports nothing from `brief.ts` or `task-review-brief.ts` (the
   latter already imports the former, so either home would make a
   cycle); the Denials text lives there too.
7. **`status`** reports, for the open session, its own
   `TaskReviewChecked` as recorded at open (never recomputed, never
   another session's), or that none was recorded.
8. **`tl next`** lists `task ruling add` after `task review`, allowed
   with no session and with one open, refused under a held restore.
9. **Dogfood-18a's follow-ups** (roadmap "Follow-ups from dogfood-18a"):
   the pinned-invocation test (`test/program/worktree-uncommitted.test.ts`)
   states its expected diff arguments itself, not through
   `trackedDiffArgs`; a refusal test uses a nested untracked path and
   asserts the directory prefix in `UncommittedEntryUnreadable.path`;
   the CHANGELOG and `src/runtime/regular-file-read.ts` say a file that
   grows after `fstat` is refused only when the bytes read pass the cap.
   Splitting `src/program/task-review.ts` is not part of this task
   (ruling 12).
10. **Module length.** New modules stay under 250 lines; put
    `task ruling add` in its own Program module, not in `task-review.ts`.
11. **`tl task status`** (design "The commands"; owner, 2026-12-04)
    lists the path's task rulings beside its reviews, in text and JSON:
    each with its id, the digest it was made at, `in force` or
    `superseded by T<n>`, the findings it settles and its text, in id
    order, under the same case-folded path identity.
12. **The split of `task-review.ts` is its own task after this one**
    (owner, 2026-12-04), behavior-preserving; the roadmap row records
    the deferral.
13. **The usable-review rule stays as approved** (owner, 2026-12-04):
    `Success`, or `ChangesRequested` with decoded findings, counts, even
    a review that stopped early with a single blocker finding. Telling a
    completed review from an early stop is a filed follow-up.
14. **Two deviations from the design's text are confirmed** (owner,
    2026-12-04): only rulings in force are copied, so no `supersedes` is
    translated, and the provenance field is `fromTaskRuling.taskPath`
    (the design says `path`). `TaskNotReviewed`'s no-write guarantee is
    session open's own (ruling 4).
15. **Large copied rulings** (owner, 2026-12-04): several long task
    rulings can make a session's implement brief too large for one
    argument; the existing launch failure stands for this slice, and a
    typed refusal at `session open` is a filed follow-up.
16. **README prose** (AGENTS.md "Writing"): write the README changes
    plainly; the humanizer skill is not in the worktree, and the
    coordinator runs that pass before the commit.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| `task ruling add` records `T1` with the resolved path and the file's current digest; a second gives `T2`. A second path with identical bytes gets its own `T1`. Editing the first file between adds records each ruling at the digest current then. A relative path and a link spelling of the first file continue its count (each tested on its own); another letter case continues it through an injected resolver that keeps both spellings and returns the bytes for each (a second spelling of one file is absent on Linux). | A project-wide counter; numbering by digest; a cached digest; the path as typed. |
| `--supersedes T1` retires T1. Each of: superseding T1 again, a T9 that does not exist, a T1 that exists only for another path (the target path having no T1 of its own), is refused with the log position unchanged, and the next successful add gets the id it would have got. | A global lookup; allowing a second supersession; counting only rulings in force for the next id. |
| `--settles` is recorded for a recorded review of the path at the current or an earlier digest. Refused: a recorded review of another path with the same finding id, a same-path intent with no record, a session review's op id, a finding id the review did not record, a bare `F2`, and `x`; a finding id holding `:` is accepted when recorded; `op:` with an empty finding id is refused; malformed references exit 2 through the CLI. `F2, F1, F2` records `F2, F1`; two reviews of the path that both recorded F1 give two distinct settled ids, and a repeated qualified id is recorded once. |  Accepting any well-formed id; matching by bare id. |
| With no session and no recorded worktree, with a failing worktree check, a mismatched pin and a non-restore hold, `task ruling add` succeeds. With a session open, and with one awaiting a handoff, it appends one `TaskRulingAdded`, and the folded session state, line and session rulings are equal before and after. Under a held restore it fails with the restore's refusal and appends nothing; while the lock is held it fails with `LockHeld`, appending nothing and reading no task file. Through the CLI with a ledger that cannot be read and a git home that would be refused, it succeeds. | Routing through the session's `ruling add`; skipping the restore check. |
| The parser refuses a missing `--task` or `--text`, a repeated single-valued flag and a malformed `TaskRulingId`, and accepts repeated `--settles`. A missing task path and a directory are refused by both `task ruling add` and `session open` (no FIFO is opened in these tests). Each usage error exits 2, and a refused path leaves both logs unchanged. A task file larger than the task-review cap is accepted by both: the ruling's digest and the session's recorded digest are the full file's, and the session's copy is byte for byte the file. | A capped read. |
| The task-review brief lists T2 (in force, made before an edit of the task, so at an earlier digest) with its full text, its digest and its settled ids, under the owner heading that says not to reopen them, and not T1 (superseded); `None.` with no ruling; the include files carry the drafter's-material label. Through Program: a ruling whose text alone makes the brief too large, and one holding a NUL (seeded into the log, since an argument cannot carry a NUL), refuse the review with the log and the published files as before and no launch. The task-review byte-limit fixture is updated for the new brief input and still matches the bytes Program publishes. | Listing every ruling; checking the brief before the rulings are added. |
| `session open` on a path with T1 (superseded), T2 and T3 appends exactly one batch: `SessionOpened`, `RulingAdded` R1 (from T2) and R2 (from T3), `TaskReviewChecked`, then the kept snapshot and `Approved`. Each copy's text is the ruling's, `supersedes` none, and `fromTaskRuling` the source's `taskPath`, `rulingId` and `taskSha256` (T2 made at an earlier digest under one spelling, T3 under another letter case of the same identity, the session opened through a link; each copy keeps its source's spelling); the append is captured to show one batch. A session `ruling add` then gets R3, and the implement brief lists R1 to R3. | Copying superseded rulings; provenance filled from the new session; ids restarting. |
| An append of only a `RulingAdded` with `fromTaskRuling` raises a log at 2 to 3; one without it leaves a log at 2; `formatNeeded` is 3 for `TaskRulingAdded` and for `TaskReviewChecked`, each alone; a `RulingAdded` without the field encodes with no `fromTaskRuling` key; the raised log read back with the current reader gives the whole `fromTaskRuling` object; a v0.2-knowing reader (`knownVersion: 2`) refuses the raised log. | A per-tag level for `RulingAdded`; a test whose batch also holds a format-3 event. |
| `session open` appends exactly today's batch when the path has no review and no ruling and `required` is false: on a log at 2 with no task history, which stays at 2; and, separately, on a log at 3 whose task history belongs only to another path. It appends `TaskReviewChecked` when the path's only history is one task ruling, and when it is one incomplete review. | Always appending; a project-wide history check; a check triggered only by usable reviews. |
| With `required` true, `session open` fails with `TaskNotReviewed` (status 1, through the CLI), publishing no task copy, keeping no ref and appending nothing, when the digest has: no review; only an incomplete intent; only an `Unclassified` record; only a `ChangesRequested` record with no decoded findings; a usable review only at an earlier digest; a usable review only of another path with the same bytes. It opens with a `Success` review, with a `ChangesRequested` review that has an unsettled finding and another HEAD, and with one whose only finding is a blocker (ruling 13); on success the recorded check has `required` true and both HEADs. The production refusal test lets startup finish first, then compares the session-open effects only. A production CLI test with a configuration file holding `required: true` shows the setting reaches the command. | Any review of the path counting; digest-only matching; requiring clean findings or the same HEAD; the setting dropped in wiring. |
| `TaskReviewChecked` names the later-recorded of two usable reviews at the digest, with their intents and records appended in opposite orders, not a newer unusable one or a newer one at another digest. A finding that a ruling in force settles is not listed; one named only in a ruling's text is. With two reviews sharing a bare finding id F1 and a ruling in force settling only the other review's F1, this review's F1 is unsettled; a finding settled only by a superseded ruling is unsettled. | The first or last record taken blindly; settling by bare id or by a superseded ruling. |
| Through the CLI: stdout is `SessionOpened`'s JSON byte for byte as an expectation written in the test gives it; stderr names the review and both actual HEAD values when they differ, the one HEAD once when they agree, `no usable review` when there is none, and each unsettled qualified id; with no check appended (a clean fixture), stderr is empty. | A wrapper or extra line on stdout; a missing unsettled id; the same HEAD shown twice. |
| The configuration decodes `taskReview` with `client` `codex` and a boolean `required`, defaults when absent, and refuses `{}`, each missing nested key, `null`, another client, a non-boolean, an extra top-level key and an extra nested key; `required` decodes both booleans. Changing only `taskReview` on an already bound target is not a `TargetMismatch`. | A lenient decoder; binding the setting. |
| The implement and correct briefs carry the Denials section's exact text after "What to do", with the test-command paragraphs where `test/format/test-brief.test.ts` expects them relative to it; the review brief carries the stop rule just before "Your reply", with the unverified-claims sentence still after the handoff; both briefs import the stop rule from the one Format module (a test reads both modules' import declarations through the TypeScript syntax tree, as `test/docs/tsdoc.test.ts` reads source). | Two identical literals. |
| `task status` lists T1 `superseded by T2`, T2 `in force`, a ruling at a digest with no review, and ids T9 and T10 in numeric order, each with its digest, settled ids and text, in text and JSON, for any spelling of the path; another path's ruling is not listed; a missing current file still shows its history. | Listing reviews only; history joined through reviews; lexical order. |
| `status`, through the CLI's encoded result, shows the open session's own recorded check with every field (`required` as recorded), unchanged after a new task review or ruling of the path is recorded; a later session opened without a check shows none, though an earlier session recorded one. | Recomputing; the last check in the log. |
| `tl next` lists `task ruling add` right after `task review`, in text and JSON, allowed with no session, with one open, with an unhealthy worktree, a mismatched pin and an unrelated hold, refused under a held restore with that refusal's reason; the CLI usage lists the command and it parses to the real command. | An unconditional "allowed"; session-only eligibility; the wrong position. |
| Dogfood-18a's follow-ups: the expected diff argv is written out in the test, `--no-ext-diff` included; the refusal of a nested untracked path keeps its whole relative path; the growth wording in both files says what `bytes.byteLength > maxBytes` checks after the read (reviewed by reading). | Building the expectation with `trackedDiffArgs`; a basename. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the four documents above and `src/domain/store-version.ts`,
   `session-events.ts`, `task-review-events.ts`, `ids.ts`, `rulings.ts`,
   `findings.ts`, `src/features/task-review.ts`, `rulings.ts`,
   `session.ts`, `command-rules.ts`, `next.ts`, `src/format/brief.ts`,
   `task-review-brief.ts`, `tarlatan-config.ts`,
   `src/program/session.ts`, `rulings.ts`, `task-review.ts`,
   `task-status.ts`, `status.ts`, `next.ts`, `session-context.ts`,
   `src/facade/cli-arguments.ts`, `cli-commands.ts`, `cli.ts`, and their
   tests, with `test/program/session-harness.ts`,
   `production-harness.ts` and `task-review-fixtures.ts`.
3. Test-first: write each test before the code it covers; you will not
   see it fail, because you cannot run Vitest. Run `bun run docs` and
   `bun run check`, the session's check commands. The owner runs the
   full suite after your step ends, before any review.
   Put new cases in focused test files under 250 lines.
4. Documentation: the Domain, Features, Format, Program and facade
   READMEs (the command, the events, the format level of `RulingAdded`
   with `fromTaskRuling`, the configuration, the briefs' Denials
   section, `session open`'s check); the root README's command list;
   CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: the brief goldens
  for implement, correct and review (`test/format/brief.test.ts`,
  `brief-rulings.test.ts`, `test/program/attempt-brief.test.ts`); the
  task-review brief tests (the rulings and include sections);
  `test/domain/store-version.test.ts` (`RulingAdded`'s level); the
  `tl next` goldens in `test/fixtures/next/`, `test/features/next.test.ts`'s
  candidate arrays and `test/program/next-task-review.test.ts`'s
  adjacency of `implement` after `task review`; the configuration
  decoder's tests; `test/features/holds.test.ts`'s event partition (both
  new events are neutral); the held-restore command matrix, which gains
  the new command and the missing `TaskReview`;
  `test/format/test-brief.test.ts` (the test-command paragraphs and the
  reviewer's claims sentence with the new sections in place); the
  encoded-events fixture and `test/domain/events-encoding.test.ts` (one
  row per new tag; the existing `RulingAdded` row kept as it is, the
  variant with `fromTaskRuling` tested on its own); `task status`'s
  goldens; `test/program/test-launch-refusals.test.ts:318-337` and
  `test/program/v021-launch-goldens.ts:43-60`, whose implement brief
  gains the Denials section while its settings, environment and argv
  checks stay; the task-review whitespace tests
  (`test/format/task-review-brief-task.test.ts:18-34`,
  `test/program/task-review.test.ts:167`,
  `test/program/task-review-brief-text.test.ts:44-50`), which ruling 3's
  placement keeps passing; the exhaustive renderer at
  `src/format/next.ts:181`. The typecheck covers `src` and `test`, and the docs build
  fails on any TypeDoc warning.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI. A new
  closed vocabulary needs a lint list change only the coordinator can
  make: use tagged classes instead.
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run is theirs and allowed. Do not
  start `claude` or `codex`; never read or print a credential.
- Bash runs only the configured commands. Read and edit files in the
  worktree with Read, Edit and Write; a Bash refusal of such an action
  means use those tools. A refusal of the effect itself is a stop:
  quote it and stop. Do not delete files; list any file to delete in
  the handoff.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, the events and
their levels, each existing test changed and why, and anything you
were unsure about.
