# Dogfood-18: task rulings, `session open`'s task-review check, briefs

## Task

Slice 2 of [the `tl task review` plan](2026-12-02-task-review-plan.md),
on [the design](2026-12-02-task-review-design.md) and
[its review](2026-12-02-task-review-design-review.md), with the owner's
rulings of 2026-12-03 recorded in
[the assisted-cycle plan](2026-11-19-assisted-cycle-plan.md) ("Slice 2's
rulings, dogfood-18a, and the first live task review"). Read all four
first; they are inside this worktree. Slice 1 (dogfood-17) and
dogfood-18a are on `main`: `tl task review`, `tl task status`, the log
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
   project lock; allowed with or without an open session, refused under
   a held restore (as `task review`'s rules do). The task path is
   resolved and read as `task review` resolves and reads it
   (`taskFileOf`'s path resolution, no byte cap), and must be a regular
   file. Appends one `TaskRulingAdded { rulingId, taskPath, taskSha256,
   text, supersedes, settles }`, format 3, where `taskPath` is the
   resolved path, `taskSha256` the file's current digest, `rulingId`
   `T1`, `T2`, ... per path (a new branded `TaskRulingId`,
   `/^T[1-9][0-9]*$/`), counted over the path's rulings with the same
   case-folded path identity `reviewsOfPath` uses
   (`src/features/task-review.ts`). Refused, appending nothing:
   `--supersedes` naming no ruling of the path, or one already
   superseded; a `--settles` id whose review is not a recorded
   `TaskReviewRecorded` of the path (any digest) or whose finding id is
   not among that review's decoded findings. `settles` is a list of
   qualified ids, each recorded once, in the owner's order.
2. **Rulings in force.** A task ruling is in force until a later ruling
   of the same path supersedes it. A finding is settled when a ruling
   in force cites it in `settles`.
3. **The task-review brief** lists the path's rulings in force, each with
   its id, the digest it was made at, the findings it settles and its
   text, under a heading that says they are the owner's and are not to
   be reopened; `None.` when there are none. It labels the include
   files as the drafter's material, to check rather than to trust
   (Pinnule item 20). The brief's NUL and size refusals cover the added
   text.
4. **`session open`** (design "The commands"; owner, 2026-12-03, ruling
   2):
   - resolves the task path as ruling 1 does (today it reads
     `options.taskFile` as given); the session's task copy and digest
     are unchanged otherwise;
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
     `ChangesRequested` with decoded findings; design "The commands"),
     with its op id, its recorded HEAD and outcome, or none; `headNow`
     is the HEAD the session opens on; `unsettled` the qualified ids of
     that review's findings no ruling in force settles;
   - with `taskReview.required` and no usable review at the digest,
     refuses with `TaskNotReviewed { taskPath, taskSha256 }` before
     anything is published, kept or appended;
   - prints its result on stdout exactly as today (`SessionOpened`),
     and the check as lines on the command's error output: the review
     used or none, the reviewed HEAD and `headNow` when they differ,
     each unsettled finding. A HEAD change does not make a review
     stale (Pinnule item 19): the design records both and the owner
     judges.
5. **Configuration**: an optional `taskReview: { client, required }`,
   `client` only `codex` (from `Clients`, not a retyped string), `required`
   a boolean; absent means Codex and not required. The strict decoder
   refuses any other key. CHANGELOG: v0.2.x refuses a configuration
   naming it.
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
   > owner deletes it.

   The review brief gains the stop half only (a reviewer has no file
   tools to be routed to): a section "If something is denied", just
   before "Your reply", holding the task-review brief's stop rule byte
   for byte (`stopRule`, `src/format/task-review-brief.ts`), moved to
   one exported constant both briefs use.
7. **`status`** reports, for the open session, its `TaskReviewChecked`
   (as recorded), or that none was recorded.
8. **`tl next`** lists `task ruling add` after `task review`, allowed
   with no session and with one open, refused under a held restore.
9. **Dogfood-18a's follow-ups** (roadmap "Follow-ups from dogfood-18a"):
   the pinned-invocation test (`test/program/worktree-uncommitted.test.ts`)
   states its expected diff arguments itself, not through
   `trackedDiffArgs`; a refusal test uses a nested untracked path and
   asserts the directory prefix in `UncommittedEntryUnreadable.path`;
   the CHANGELOG and `src/runtime/regular-file-read.ts` say a file that
   grows after `fstat` is refused only when the bytes read pass the cap.
   Splitting `src/program/task-review.ts` is not part of this task.
10. **Module length.** New modules stay under 250 lines; put
    `task ruling add` in its own Program module, not in `task-review.ts`.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| `task ruling add` on a path with no ruling records `T1` with the resolved path and the file's current digest; a second gives `T2`; a ruling of the same file named through a link, a relative path or other letter case continues the same count. | Ids per session; the path as typed. |
| `--supersedes T1` retires T1: a later brief and `session open` see T2 only; superseding T1 again, or a T9 that does not exist, or a ruling of another path, is refused with nothing appended. | Superseding by id without the path. |
| `--settles <opId>:F2` is recorded when that review of the path recorded F2; refused for an op id that is not a task review of the path, for a session review's op id, and for F9 that the review did not record. | Accepting any well-formed id. |
| A ruling is added while a session is open and leaves the session's state, line and rulings unchanged; refused under a held restore. | — |
| The task-review brief lists T2 (in force) and not T1 (superseded), each with its digest and settled ids, and says `None.` with no ruling; the include files are labeled as the drafter's material. | Listing every ruling. |
| `session open` on a path with rulings T1 (superseded), T2, T3 appends `SessionOpened`, `RulingAdded` R1 (from T2) and R2 (from T3) with `fromTaskRuling`, `TaskReviewChecked`, then the existing kept snapshot and `Approved`, in one batch; a later `ruling add` in the session gets R3; the implement brief lists R1 and R2. | Copying superseded rulings; ids restarting. |
| A `RulingAdded` with `fromTaskRuling` raises a log at 2 to 3; one without it leaves a log at 2; a v0.2-knowing reader (`knownVersion: 2`) refuses the raised log as newer. | A per-tag level for `RulingAdded`. |
| `session open` with no review and no ruling of the path and `required` false appends exactly today's batch and leaves a log at 2 at 2. | Always appending `TaskReviewChecked`. |
| With `required` true and no usable review at the digest (none; only an `Unclassified` one; a usable one at an earlier digest), `session open` fails with `TaskNotReviewed`, publishes nothing, keeps no ref, appends nothing; with a usable review at the digest it opens. | Any review of the path counting. |
| `TaskReviewChecked` names the latest usable review at the digest, its recorded HEAD, the opening HEAD, and exactly the findings no ruling in force settles (a finding settled only by a superseded ruling is unsettled). | Settling by a superseded ruling; settling by the id in the text. |
| The check's lines go to the error output and stdout is `SessionOpened` byte for byte as before. | — |
| The configuration decodes `taskReview` with `client` `codex` and a boolean `required`, defaults when absent, and refuses another client, a non-boolean, and an extra key. | A lenient decoder. |
| The implement and correct briefs carry the Denials section's exact text after "What to do"; the review brief and the task-review brief carry the same stop rule from one constant. | Two copies of the text. |
| `status` shows the open session's recorded check, and none for a session opened without one. | — |
| `tl next` lists `task ruling add` allowed with no session and with one open, refused under a held restore. | — |
| Dogfood-18a's follow-ups: the expected diff arguments are written out in the test; a nested path's prefix is kept in the refusal. | Building the expectation with `trackedDiffArgs`; a basename. |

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
3. Test-first: write each test before the code it covers. Run
   `bun run docs` and `bun run check`, the session's check commands; you
   cannot run Vitest, and the owner runs the full suite after each step.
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
  `tl next` goldens in `test/fixtures/next/`; the configuration
  decoder's tests; the encoded-events fixture.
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
