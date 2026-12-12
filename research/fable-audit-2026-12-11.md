# Fable audit, 2026-12-11

Read-only audit of tarlatan at `5f679af` on `assisted`, by a Claude
agent (Fable 5.2), under the owner's standing order: work loss first,
then gates that pass when they should not, then other correctness bugs.
Four findings, five suspicions. About 350k of the 400k token budget was
used.

## Method

Read, in order: AGENTS.md; the skills gate-integrity (in full to
section 4, headings after), root-cause-debugging, adversarial-procedure-
review and decision-core-architecture (headings); the roadmap's outline
and, by search, its "Carried from", "Found in" and "Tech debt" sections;
the architecture audit in full. Then the code, storage first:

- Runtime: `project-lock.ts`, `project-log.ts`, `project-log-append.ts`,
  `sqlite-transaction.ts`, `sqlite-open.ts`, `sqlite-wal.ts`,
  `sqlite-store.ts`, `state-file-publish.ts`, `spawn.ts`,
  `raw-output.ts`, `stdout-lines.ts`, `child-output.ts`, `child-pipe.ts`,
  `snapshot.ts`, `remove-tree.ts`.
- Program: `attempt.ts`, `attempt-run.ts`, `attempt-end.ts`,
  `step-cost.ts`, `review-rollout.ts`, `client-watch.ts`, `handoff.ts`,
  `handoff-facts.ts`, `close-batch.ts`, `session.ts`, `restore.ts`,
  `restore-command.ts`, `restore-admission.ts`, `snapshot.ts`,
  `snapshot-keeper.ts`, `snapshot-keeping.ts`, `check.ts`,
  `check-run.ts`, `check-export.ts`, `check-append.ts`,
  `target-binding.ts` (head).
- Features and Format: `settle.ts`, `step-outcome.ts`,
  `check-outcome.ts`, `command-rules-restore.ts`,
  `command-rules-checked.ts`, `check-facts.ts`, `standing-gate.ts`,
  `session-phases.ts` (the review predicates), `binding.ts`,
  `target-binding.ts`; `findings.ts`, `findings-block.ts`, `claude.ts`,
  `check-command.ts`, `check-commands-field.ts`,
  `tarlatan-config-checks.ts`.
- The gates around the code: `package.json` scripts, the three
  workflows in `.github/workflows/`, `eslint.config.js`,
  `eslint.rules.js` (the config builder), `eslint.limits.rules.js`,
  `typedoc.json`, and a search of `test/` for skipped, focused and
  conditional tests.

Run, all from the scratch directory or without writing to the
repository: `pipe-hold.ts` (the production `startClientWith` with a
child that leaves a background process); `sync.ts` (SQLite's defaults
under Bun 1.4.5); `lint-probe.mjs` (ESLint's API over the repository's
own config with text that is never written to disk). No test file of
the repository was run. One early interim finding was withdrawn after
the coordinator pointed to its owner ruling; it is under "Duplicates".

Most of what I read is fail-closed and already shows the marks of
several review rounds. The findings below come from assumptions that sit
between components, which a review of one diff does not see.

## Findings

### F1. Log and ledger commits are not flushed to storage

Severity: work-loss (needs a power loss or a kernel panic; a killed
process is not enough). Confirmed by a run.

`src/runtime/sqlite-open.ts:119` (`walTaken`) sets `busy_timeout`,
the kept-WAL file control and `journal_mode=WAL` on a writer, and nothing
else; no module in `src/` sets `PRAGMA synchronous` or `fullfsync` (grep
for either word finds none). On this machine Bun 1.4.5 uses Apple's
SQLite 3.51.0, whose default in WAL mode is `synchronous=1` (NORMAL):
a commit appends to the WAL and returns without an fsync; only a
checkpoint syncs. So the last commits of the project log and of the
ledger can roll back after a power loss, although each append returned
success.

The rest of the write protocol is built on the opposite assumption.
`src/runtime/state-file-publish.ts:83` (`publishWith`) fsyncs the file,
renames it
and fsyncs the directory "before the record that names them"
(`src/program/attempt.ts:3-4`), and then the record itself is the one
write that is not durable. Concrete outcome: batch F (`Finished`,
`ReportRecorded`, `FindingsRecorded`, `SnapshotKept`) of a review that
`tl` printed as finished is gone after the restart; the log shows
`Launched` with no `Finished`, the published handoff and findings draft
sit on disk unnamed, and the documented recovery for that state
(`step-ended`, then `retry` or `close --interrupted`) runs the review
again. The two stores can also disagree, since each loses its own tail:
a ledger `Grant` may be lost while the log keeps the `Intended` that
names it, or the reverse.

Run (scratch `sync.ts`, a fresh database opened as `connectSqlite` opens
it, then `PRAGMA journal_mode=WAL`):

    1.4.5 { v: "3.51.0" } { synchronous: 1 } { fullfsync: 0 }
    { checkpoint_fullfsync: 1 }

Why the tests miss it: the storage tests assert `busy_timeout` and the
journal mode on the production connection (`busyTimeoutOf` through
`openProjectLogWith`); none reads `synchronous`. The module comment of
`project-log.ts` names SQLite's documentation as its evidence for the
busy wait and says nothing about when a commit is durable. No README
or `docs/how-it-works.md` states a durability rule for the stores (grep
for "synchronous", "durab", "power" finds nothing).

Sketch of a failing test: open the log through `openProjectLogWith`
with a recording `connect`, then expect `PRAGMA synchronous` to read 2
(FULL) on that connection, beside the existing `busy_timeout` test. On
macOS, `fullfsync` decides whether the drive's cache is flushed too;
that is the owner's call, since it costs time on every append.

### F2. A second state directory under one project id cancels live grants

Severity: correctness (pacing: reservations of running steps vanish).
Argued from the code; not run.

`src/features/settle.ts:172` (`actionFor`) cancels, as an orphan,
every open grant of `project` that no `Intended` in the log it was given
names. That is right only if the ledger's grants for one project id are
all recorded in one log. The ledger is shared by every instance on the
machine (`docs/how-it-works.md:359`), grants are keyed by project id,
and the only binding checks run the other way: a state directory is
bound to one project id and one ledger (`src/features/target-binding.ts`,
`src/features/binding.ts`). Nothing in the ledger binds a project id to
one state directory. So two configurations that name the same
`projectId` with different state directories (a second supervisor
worktree for the same target, or a copied configuration with a new
state directory, which the target binding accepts because the new
directory has no binding yet) each hold their own lock and log, and:

1. Instance A admits a step: `Grant` in the ledger, `Intended` in A's
   log, the client runs for an hour under A's lock.
2. Any command of instance B that settles (every launch, every close,
   `ledger settle`) reads B's log, finds no `Intended` for A's grant and
   writes `GrantCanceled(orphan)`.
3. A's reservation no longer counts, in B or in any other project, while
   A's client is still spending. When A finishes, `isOpenOf`
   (`settle.ts:191`) skips the canceled grant, so the step is never
   charged either.

Admission then admits against a window that looks emptier than it is.
Nothing is printed: B's settle is silent.

Closest test: `test/features/settle.test.ts` generates one log and one
project's grants; `test/program/lifecycle-property.test.ts` models
several projects, each with its own id.

Sketch of a failing test: a ledger snapshot with one open grant of
project `p`; `settleActions(logB, snapshot, p)` with a `logB` that holds
no `Intended` for it returns `CancelOrphan`. A guard would be a ledger
row that binds a project id to its log (the state directory's path or a
log id) at first start, checked beside `LedgerBound`.

### F3. A comment switches off the house lint rules

Severity: gate. Confirmed by a run.

AGENTS.md says "No lint-disable comments", and `eslint.rules.js:46-47`
says "No rule here may be switched off by a comment". Only the limits
config enforces that: `eslint.limits.rules.js:164` sets
`linterOptions: { noInlineConfig: true }` and has the must-fail fixture
`lint-fixtures/limits/src/no-inline-config.ts`. `buildConfig` in
`eslint.rules.js:106` sets no `noInlineConfig` and no
`reportUnusedDisableDirectives`, and no test or script scans `src/` for
a directive (a search of `test/`, `tools/` and the configs for
`eslint-disable` finds only the limits fixture). So `bun run lint`, the
gate for the layer table, the closed vocabularies, the Effect rules and
the core syntax bans, accepts any violation that has a directive
comment, and reports nothing.

Run (`lint-probe.mjs`, ESLint's `lintText` with the repository's
configs; nothing written to the repository):

    as on disk errors 57 suppressed 0
    with /* eslint-disable */ first errors 0 suppressed 57
    src probe errors 1 [ 'no-restricted-syntax' ] suppressed 0
    src probe, disable-next-line errors 0 [] suppressed 1

The first pair is `lint-fixtures/src/features/bare-names.ts` under the
fixtures' config; the second is a one-line module holding `"claude"`,
linted as `src/features/counting.ts` under the root config.

Why the tests miss it: `test/lint/fixtures.test.ts` checks that each
must-fail file fails; `test/lint/limits.test.ts` checks the directive
only for the limits config. An implementer agent working on tarlatan
itself, blocked by a rule, can pass `bun run check` this way; the rule
against it is prose that only a reviewer enforces.

Sketch of the fix and its test: add `linterOptions: { noInlineConfig:
true }` to the first block of `buildConfig`, and a fixture under
`lint-fixtures/src/` whose only defect is hidden behind `/*
eslint-disable */`, asserted in `fixtures.test.ts` with the "has no
effect" message as the limits test does. Per AGENTS.md the same line
belongs in the reference config in the owner's skills repository.

### F4. `main` can land a commit whose docs build fails

Severity: gate (low). Read from the workflow files; not run.

AGENTS.md requires `bun run check`, `bun run test` and `bun run docs`
before any commit, the docs build free of warnings. `typedoc.json` sets
`treatWarningsAsErrors` with `notDocumented`, `invalidLink` and
`notExported` validation, so the docs build is a real gate on TSDoc
links and exports. `.github/workflows/check.yml` runs only `bun run
check` and `bun run test`. `.github/workflows/land.yml` fast-forwards
`main` as soon as `check` succeeds on `assisted`, and only then starts
`docs.yml`, which runs `bun run docs` on `main`. A commit with a broken
`{@link}` or an export typedoc cannot resolve therefore lands, and the
failure shows up afterwards as a failed deployment. `land.yml`'s comment
says `main` only moves to "a commit Linux CI passed"; for the docs gate
that is not so.

`test/docs/tsdoc.test.ts` covers a missing comment but not typedoc's link
and export validation, so `bun run test` does not stand in for it.

Fix sketch: add `- run: bun run docs` to `check.yml` (the job already
installs Bun), so `land.yml`'s condition covers it.

## Suspicions

- `launchAndShow` (`src/program/attempt-run.ts:120`) starts the
  client and then appends `Launched`. If that append fails (a full disk,
  a busy log), the command ends with the client running and no process
  group in the log. A test that fails the second append and then reads
  what `status` offers the owner would confirm whether the group can
  still be found.
- The state directories live under `~/Desktop`. If the Mac syncs Desktop
  to iCloud, SQLite's WAL, `-shm` and lock files and the POSIX locks the
  project lock relies on sit on a synced folder. `brctl status` or the
  System Settings pane would say whether it applies; I did not look.
- `tseslint.configs.strictTypeChecked` bans `@ts-ignore` and
  `@ts-nocheck` but, by its defaults, allows `@ts-expect-error` with a
  description. Linting a probe with such a comment through the root
  config would confirm whether the baseline's "no type-checker
  suppression comments" has a gate.
- The findings decoder takes the last fenced `json` block of the
  reviewer's final message (`src/format/findings-block.ts`). A reviewer
  that follows its findings block with a second `json` block holding
  `[]` (an example, a corrected list) records a passing review. The
  `Review incomplete:` marker does not cover it. A fixture with two
  blocks, the last one empty, would show whether anything else refuses.
- `fsyncSync` in `state-file-publish.ts` is `fsync(2)`, which on macOS
  does not flush the drive's cache (`F_FULLFSYNC` does). Together with
  F1 this decides what "published before the record" means across a
  power loss; whether Bun's `fsyncSync` maps to `F_FULLFSYNC` on macOS
  needs a check of Bun's source or an `fs_usage` trace.

## Areas examined and found sound

- The conditional append: the position check, the version raise and the
  inserts in one `BEGIN IMMEDIATE`; the transaction bracket rolls back
  on failure, on interruption and on a failed COMMIT.
- The project lock: refused at once, released by the operating system
  when the holder dies; every `log.append` site in Program runs
  under it, so no command appends concurrently with a
  running step or check.
- The writer's open: version read before any write, WAL required, kept
  WAL files, a newer store refused untouched.
- State-file publication: temporary file, fsync, rename, directory
  fsync, private mode by exclusive create.
- Client output: every byte to the raw file before the queue, strict
  UTF-8 per whole line, a raw-file write failure reported at the exit.
- Classification and decoders: a malformed stream line, a missing
  result, a non-zero exit, a missing or malformed findings block and a
  repeated finding id all give an unusable outcome; none gives a pass.
- The checks configuration: at least one command, strict keys, so
  `checkOutcome`'s "every command exited 0" cannot pass on an empty
  list; a lost or skipped entry never reads as passed.
- Restore: pre-checks before the request, intent before effect, the
  result read from a fresh snapshot, never from git's exit codes.
- Keeping snapshots: commit and ref before the log record, the ref
  created only when absent and not symbolic.
- Tree removal: no-follow removal through `shutil.rmtree`, skipped when
  the guarantee is absent.
- The test suite's own shape: 810 `*.test.ts` files, no focused test,
  one `skipIf` (Linux-only, which CI runs), and the early returns I
  found each follow an assertion of the same condition.
- `land.yml`: lands only the tested commit of a push to `assisted` in
  this repository, without force.

Not examined: `next`, `await`, `task review`, `tl change`, the briefs,
`tl-test` and its holder, the Codex home, pacing and admission
arithmetic, the status reads, and the two areas the brief excluded.

## Duplicates skipped

- A launch waits for the client's output to close, which a descendant
  holding the pipe delays past the leader's exit (`src/runtime/spawn.ts`,
  the `close` handler). I reproduced it (8 s for `sleep 8 &`), then
  learned it is deliberate: `src/program/README.md:64`, owner ruling on
  L01 of 2026-11-20, with `test/program/inherited-pipe.test.ts`. One
  note for that ruling: after the documented recovery, a finished run's
  output exists only in `<raw>.streaming`, which no command reads.
- A terminal signal to `tl` runs no finalizer and leaves the client
  running: roadmap, "Carried from dogfood-33" (line 1185) and A4.
- The check gate counts a check that read `Failed`: dogfood-27 rulings 1
  and 2, stated in `src/features/command-rules-checked.ts`.
- A logged change or an overrule does not unseat a gate review:
  dogfood-23 rulings 2 and 22.
- Ignored files are outside every snapshot, check export and review:
  stated in `src/program/snapshot.ts` and roadmap A3.
- Vendor wire values in Features, git exit codes in Program and the
  other layer drifts: the architecture audit, sections 1 to 7.
- The handoff may be a short last `result` after background watchers:
  roadmap, "Feedback from Pinnule" (line 268).
