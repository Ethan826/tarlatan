# Dogfood-17: log format levels, `tl task review` and `tl task status`

## Task

Slice 1 of [the `tl task review` plan](2026-12-02-task-review-plan.md),
on [the design](2026-12-02-task-review-design.md) (approved 2026-12-02)
and [its review](2026-12-02-task-review-design-review.md). Read all
three before any code; they are inside this worktree. The fresh task
review will sit beside this file.

After this task a coordinator can run `tl task review <task file>
[--include <file>]...`: Codex reviews the task, in the controlled
read-only environment `review` uses, on the supervisor worktree, and the
review is recorded in the log against the task copy's digest. `tl task
status <task file>` shows a path's reviews. Task rulings, `session open`
and the brief changes are slice 2.

### Input domain

Task files anywhere on the owner's disk (absolute, resolved paths),
includes likewise; an open session or none; the Codex pin, home and
login as `review` judges them; Codex runs that succeed, request changes,
are rate limited, crash or print no findings block.

### Owner rulings for this task (do not reopen)

The design's rulings 1 to 6 hold (Codex only; no pacing and no
`--waive`; allowed while a session is open; the reviewer reads only the
worktree and the includes). Slice-specific:

1. **Format levels** (design "The log"; review I3). Replace
   `raisesLogFormat` (`src/domain/store-version.ts:143`) with
   `formatNeeded(event): 1 | 2 | 3`, and `knownLogVersion` becomes 3
   (`:38`). Level 2, exactly as today: `FindingsRecorded`, `RulingAdded`,
   `FindingOverruled`, `RoundsGranted`, `SnapshotKept`, `RetryRequested`,
   `StepRetried`, `RetryIncomplete`, `RetryUnverified`, `BackUpRequested`,
   `BackedUp`, `BackUpIncomplete`, `BackUpUnverified`,
   `ReviewRolloutRecorded`, `ReviewRolloutMissing`, and `SessionClosed` of
   kind `unconverged`; every other present tag is level 1; the three new
   events are level 3. The append (`src/runtime/project-log.ts:126-151`,
   inside `appendTx`'s transaction) raises the log to the batch's highest
   level, only when that level is at least 2 and above the log's present
   version (a log at 0 or 1 stays as it is for a level-1 batch); it never
   lowers a version. `raised` writes the batch's level, not
   `knownLogVersion`.
2. **Events** (format 3, in `src/domain/`; owner, review B1, B2, I8, M4):
   - `TaskReviewIntended { opId, taskPath, taskCopy, taskSha256,
     includes: [{ source, copy, sha256 }], headRevision, client, brief:
     { path, sha256 } }`;
   - `TaskReviewLaunched { opId, pgid, leaderStartedAt }`;
   - `TaskReviewRecorded { opId, outcome, findings, rollout, files }`:
     `outcome` a `StepOutcome`; `findings` an `Option` of the findings,
     present exactly when the outcome is usable for a reviewer and the
     block decoded (mirror `src/program/review.ts:148-157`); `rollout`
     either `Recorded { threadId, sourcePath, rolloutPath, rolloutSha256 }`
     or `Missing { reason }`; `files` the paths and SHA-256 of the raw
     output, the handoff and the last message.
   No existing event changes. Use tagged classes, not new closed string
   vocabularies (the closed-name lint lists only the coordinator can
   edit).
3. **The launch protocol**, under the project lock, in this order:
   (1) resolve every path (task, includes) with `canonicalPathOf`
   (`src/runtime/canonical-path.ts`) and check each is a regular file with
   `regularFilePresent` (`src/runtime/file-presence.ts`), through a new
   capability, before anything is published (a FIFO is never read; a
   refusal publishes nothing and appends nothing); (2) the rules of a new
   `TaskReview` command (`src/features/command-rules.ts`):
   `[lock, heldFor, worktree, pin, noNonQuotaHold]` with the provider
   Codex (both pins are checked: the installed Codex against the
   configured pin through the `pin` rule, `command-rules.ts:541,569`;
   and the configured pin against the verified one,
   `requireVerifiedPin`, `review.ts:137`); (3) prepare the Codex home and
   check its login (`review.ts:120`); (4) publish the copies flat in the
   state directory (`task-review.<opId>.task.md`,
   `task-review.<opId>.include-<n>`) and hash them; publish the brief
   (`task-review.<opId>.brief.md`), refusing with a typed error a brief
   over 128 KiB (one argv element, Linux's `MAX_ARG_STRLEN`); (5) append
   `TaskReviewIntended`; (6) launch Codex with `codexReviewArgv` and
   `reviewerEnvironment` (`review.ts:121-122`) through
   `capabilities.startClient` in the worktree, append
   `TaskReviewLaunched`, publish `task-review.<opId>.{raw.jsonl,
   handoff.md, last-message.txt}` and, when findings decoded, the draft
   `task-review.<opId>.findings-draft.md` with qualified ids; (7) find
   the rollout as `review` does and copy it to
   `task-review.<opId>.rollout.jsonl`; (8) append `TaskReviewRecorded`.
   Skipped: admission and grants, the snapshot and kept refs, the line,
   rounds, handoff approval. Build it as its own Program module with a
   `TaskReviewContext` that `Pick`s from `SessionCapabilities`, so the
   harnesses keep compiling. Reuse as they are: `requireVerifiedPin`,
   the rule and log readers, `prepareCodexHome`, `codexReviewArgv`,
   `reviewerEnvironment`, `startClient`, `classifyAttempt`,
   `codexDecoded`, `usable`, `decodeFindingsBlock`, `renderFindingsDraft`,
   `singleThread`, `singleRollout`, `codexThreadStarts`, the strict UTF-8
   helpers. Export unchanged, or move unchanged: `lastMessage`,
   `findingsOf`, `findingsOfMessage`, `notUtf8Findings`
   (`review.ts:250-269`), `shown` (`attempt-run.ts:143`). Split
   `recordedRollout` into a finder returning the thread, source and
   digest and per-caller event builders, keeping `review`'s events
   byte for byte. No new process module.
4. **The task-review brief** (Format): its own lead sentence; the
   design's five questions; the task's text from the published copy;
   the include copies' paths; read only the worktree (its working
   directory) and those copies; the stop rule (a denied effect: quote it
   and stop); then the findings block format, split out of the private
   `findingsRequest` (`src/format/brief.ts:74`) so `reviewBrief`'s bytes
   do not change.
5. **`tl task status <task file>`**, read-only like `status`: for the
   path's current bytes and every earlier digest recorded for it, each
   review with its outcome, usable or not, its files and their integrity
   (as `status` checks reports), incomplete reviews with their group id
   and start time, other recorded paths with the same digest; a missing
   file shows its history with the current file marked absent. Text by
   default and `--json`, as `tl next` does (a Domain report, a Format
   renderer).
6. **The CLI** (review I5): `task review <task file> [--include <file>]...`
   and `task status <task file> [--json]`; the parser accepts the
   positional task file and a repeated `--include` for these commands
   only. `tl next` lists `task review <task file>` after `session open`,
   with its verdict from the `TaskReview` rules; `providerOf`
   (`src/program/next.ts:122`) maps it to Codex.
7. **Paths.** The task path and include sources are recorded absolute and
   resolved.

The v0.2.3 files that decide a log's version (`store-version.ts`,
`sqlite.ts`, `project-log.ts`, `state-read.ts`) are byte-identical to
this worktree's (the reviewer checked), so a release that knows 2 is
tested here directly; do not read anything outside the worktree.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A `FindingsRecorded` appended to a log at 2 leaves it at 2; a level-2 event on a log at 3 leaves it at 3; `TaskReviewIntended` raises a log at 1 or 2 to 3 in the append's transaction; a batch of a v0.2 event and a level-3 event raises to 3; a level-1 batch leaves a log at 0 at 0; a refused append (`PositionMoved`) leaves the version. | A yes-or-no raise to `knownLogVersion`. |
| A reader that knows 2 (`openWriter` with `knownVersion: 2`, or `decideStoreVersion(read, 2)`, beside `v011Known` in `store-version.test.ts`) gives `StoreNewer { found: 3 }` for a log a task review raised. | A log at 2. |
| A task review with the fake Codex records intent, launch, outcome, findings, rollout and files in order; the draft carries qualified ids; the brief embeds the task copy's text and names each include copy. | Events checked by membership only. |
| The fake Codex edits the task file during the run: the brief and the digest are the copy's. | A brief read from the original path. |
| Rate limited, crashed, and no findings block: each recorded with `findings` absent and no draft; `Success` with an empty list and `ChangesRequested` with findings present. | An empty list standing in for "none". |
| Each refusal (no Codex login; the configured pin not the verified one; the installed Codex not the configured pin; a held restore; a missing task file; an include that is a directory; a FIFO include; a brief over 128 KiB) appends nothing, publishes nothing and expires no waiver. | A refusal after `TaskReviewIntended`. |
| A task review runs while a session is open and leaves the session's state and line unchanged. | — |
| `task status` shows a usable review, an `Unclassified` one as not usable, an incomplete one with its group id, an earlier digest, a same-bytes path, an edited report as an integrity failure, and a missing current file. | — |
| `tl next` lists `task review` allowed with no session and with one open, refused under a held restore, and refused when Codex's pin mismatches while Claude's matches. | A provider defaulting to Claude. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the design, its review and the plan, and
   `src/domain/store-version.ts`, `events.ts`, `session-events.ts`,
   `outcomes.ts`, `findings.ts`, `profiles.ts`, `codex-home.ts`,
   `src/runtime/project-log.ts`, `src/features/command-rules.ts`,
   `step-outcome.ts`, `client-environment.ts`, `src/program/review.ts`,
   `attempt-run.ts` (the rollout step), `next.ts`, `status.ts`,
   `src/format/brief.ts`, `findings.ts`, `next.ts`,
   `src/facade/cli-arguments.ts`, `cli-commands.ts`, and their tests,
   with `test/program/session-harness.ts` and `production-harness.ts`.
3. Test-first. `bun run docs` and `bun run check`.
4. Documentation: the Domain, Format, Program and facade READMEs (the
   two commands, the events, the format levels), CHANGELOG lines under
   "Unreleased" (the log moves to 3 with the first task review; v0.2.x
   then refuses it).

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list each existing test you changed and why. Expected (review I2):
  `test/runtime/project-log.test.ts:146, 170-180, 207`;
  `test/runtime/state-read-files.test.ts:141, 184, 253`;
  `test/domain/store-version.test.ts:73, 88, 98, 102` and its
  `raisesLogFormat` block (:132-170); `test/features/holds.test.ts:178-212`
  (`neutralKinds`); `test/features/next.test.ts:143, 153`; the `tl next`
  goldens in `test/fixtures/next/`; the encoded-events fixture. A test that
  compares a version to `knownLogVersion` after a v0.2 event uses the
  literal 2; the literal 2s at `project-log.test.ts:226, 234, 289, 301`
  (a v0.2 event raises 1 to 2, not 3) stay as they are.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`; never read
  or print a credential.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, the events and
their levels, which rollout option you chose, each existing test changed
and why, and anything you were unsure about.
