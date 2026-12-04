# Dogfood-18a: the task review's worktree record and task text

## Task

Four follow-ups from dogfood-17's review 5, filed by the owner's ruling
R5 (2026-12-02) "before or with slice 2" and placed before slice 2 by
the owner on 2026-12-03. They fix how `tl task review` records the
supervisor worktree it reviewed (dogfood-17 owner ruling R4: HEAD plus,
when the worktree held changes, a digest of them) and how its brief
carries the task. Read [the design](2026-12-02-task-review-design.md),
[the plan](2026-12-02-task-review-plan.md) and the dogfood-17 record in
[the assisted-cycle plan](2026-11-19-assisted-cycle-plan.md) ("Dogfood-17")
first; they are inside this worktree. The task review will sit beside
this file.

The code is `src/program/worktree-uncommitted.ts` (the observation),
`src/format/uncommitted-manifest.ts` (the manifest), `src/runtime/git.ts`
(the runner), `src/program/task-review.ts:267-285` (`allowedOn`, where the
observation runs) and `src/format/task-review-brief.ts:120` (the task
text).

### Input domain

A supervisor worktree that is clean or holds tracked changes (text in
any encoding, binary) and untracked entries (regular files, links,
FIFOs and other kinds, files that cannot be read, files removed while
being read); git commands run by the owner in that worktree while a
task review starts; task files of any bytes that decode as UTF-8.

### Owner rulings for this task (do not reopen)

The design's rulings and dogfood-17's R4 hold: the reviewer reads the
live worktree, and the intent records HEAD plus, when the worktree held
changes, one digest of them.

1. **The tracked diff by its raw bytes** (review 5, F1). The diff is
   hashed as git printed it, never decoded: a diff with bytes that are
   not UTF-8 (a Latin-1 0xE9 in a tracked text file) no longer refuses
   the review. Add to `src/runtime/git.ts` a runner that returns stdout
   as raw bytes, beside `RunGit`, built on the same drain
   (`drainChild`, `keepEveryByte`) and the same environment as
   `pinnedGitWith`, with stderr still decoded as today; no new process
   module and no change to `RunGit`'s behavior. The manifest
   (`uncommittedManifest`) records the diff's SHA-256 in place of its
   text: `{ diffSha256, untracked }`. The digest a dirty worktree
   records therefore differs from dogfood-17's for the same changes;
   v0.3.0 is unreleased, so no migration is needed, and the CHANGELOG
   line under "Unreleased" says the digest's definition.
2. **An untracked file is recorded by its contents or the review is
   refused** (F2). When a listed untracked path reads as
   `EntryUnreadable` or `EntryAbsent` (`src/runtime/worktree-entries.ts`),
   the task review fails with a new typed error,
   `UncommittedEntryUnreadable { path, reason }` (`absent` for a missing
   one), before it publishes anything or appends anything. A regular
   file stays its bytes' SHA-256 and executable bit, a link its text's
   SHA-256, and any other kind (a FIFO, a socket) its kind alone, as
   today: none of those is opened.
3. **One HEAD for the whole observation** (F3). The tracked diff names
   the revision the worktree check returned, not `HEAD`
   (`git diff ... <head> --`). After the untracked files are read, the
   observation reads HEAD again (`git rev-parse --verify HEAD` through
   the same pinned runner) and fails with a new typed error,
   `WorktreeHeadMoved { recorded, now }`, when it is not that revision;
   nothing is published or appended. `git status` cannot name a
   revision, so this later check is what binds its verdict to the
   recorded HEAD. Blind spot, to state in the module comment: a HEAD
   moved and moved back during the observation is not seen.
4. **The task's exact text in the brief** (F4). The task section of the
   task-review brief is the published copy's text exactly as decoded,
   trailing whitespace and final newlines included; only a copy of zero
   bytes is shown as `(empty)`. The implement, review and correct
   briefs (`src/format/brief.ts`, `fileText`) do not change.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A worktree whose tracked text file holds the byte 0xE9 (not UTF-8) is reviewed, and its intent records `WorktreeUncommitted` with the SHA-256 of a manifest whose `diffSha256` is the SHA-256 of git's raw diff bytes (compute the expected value in the test from the same git command's bytes). | A diff decoded leniently (U+FFFD) and hashed: two different non-UTF-8 diffs give one digest. Test it with two files differing only in one non-UTF-8 byte: their digests differ. |
| The new runner returns every byte git printed, a non-UTF-8 byte and a byte split across chunks included (a fake child, as `readGitChild`'s tests do). | A runner that decodes and re-encodes. |
| An untracked file that cannot be read (mode 000; the suite runs as a non-root user, as `test/runtime/git-repo.ts` relies on) fails the task review with `UncommittedEntryUnreadable` naming its path; an untracked file removed between the listing and the read (an injected entry reader returning `EntryAbsent`) fails with reason `absent`; in both, nothing is published and nothing appended. | A refusal after `TaskReviewIntended`, or a digest of the error text. |
| An untracked FIFO is recorded by its kind and never opened (the test finishes; no reader blocks). | — |
| HEAD moved between the worktree check and the end of the observation (an injected runner whose `rev-parse` answers another revision) fails with `WorktreeHeadMoved { recorded, now }`, nothing published or appended. | A check of HEAD before the status only. |
| The tracked diff's arguments name the recorded revision, not `HEAD` (assert the argv the runner received). | `HEAD` in the argv. |
| A clean worktree still records `WorktreeClean` and runs only `git status`. | — |
| A task copy ending in spaces and two newlines appears in the brief byte for byte, and the brief's digest is recorded as before; a zero-byte copy shows `(empty)`; a copy of only whitespace shows that whitespace. | `trimEnd`. |
| The implement, review and correct briefs are unchanged for the same inputs (their existing tests pass unchanged). | — |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/runtime/worktree-entries.ts`,
   `src/domain/task-review-events.ts`, `src/domain/worktree.ts`, and
   their tests (`test/program/task-review.test.ts`,
   `test/program/task-review-fixtures.ts`,
   `test/format/task-review-brief.test.ts`, `test/runtime/git.test.ts`).
3. Test-first. `bun run docs` and `bun run check`.
4. Documentation: the Program and Runtime READMEs where they describe
   the observation and the runner; CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list each existing test you changed and why. Expected: the tests that
  pin a dirty worktree's digest, and those that pin the task-review
  brief's task section for a copy with trailing whitespace.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit; no `git` other than `git status` and `git diff` outside
  a test's own repository. Do not start `claude` or `codex`; never read
  or print a credential.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, the new runner and
errors, each existing test changed and why, and anything you were unsure
about.
