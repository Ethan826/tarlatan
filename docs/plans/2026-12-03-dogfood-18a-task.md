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
first; they are inside this worktree. This task was reviewed with
`tl task review` (runs `task-review.mx8cc8gp-6fl4et` and the one after
this revision); the owner's answers are rulings 5 and 6 below.

The code is `src/program/worktree-uncommitted.ts` (the observation),
`src/format/uncommitted-manifest.ts` (the manifest), `src/runtime/git.ts`
(the runner), `src/program/task-review.ts:267-285` (`allowedOn`, where the
observation runs), `src/runtime/worktree-entries.ts` (the entry reader)
and `src/format/task-review-brief.ts:126` (`taskText`).

### Input domain

A supervisor worktree that is clean or holds changes git reports:
tracked changes (text in any encoding, binary) and the untracked
entries `git ls-files --others --exclude-standard` lists (regular
files, links, and special entries when git lists them; files that
cannot be read; files removed between the listing and the read). Git
commands run by the owner in that worktree while a task review starts.
Task files whose bytes decode as UTF-8, of any size, a NUL included.

What the digest does not cover (ruling 6; state it, do not fix it):
changes git does not report (a `skip-worktree` or `assume-unchanged`
entry, a staged change edited back to HEAD in the working tree, which
`status` shows and the net diff does not), entries git does not list,
and files written while they are read. Two equal digests mean git
reported the same net diff and listed the same untracked entries with
the same contents when each was read; they do not prove two reviewers
saw the same files.

### Owner rulings for this task (do not reopen)

The design's rulings and dogfood-17's R4 hold: the reviewer reads the
live worktree, and the intent records HEAD plus, when the worktree held
changes, one digest of them.

1. **The tracked diff by its raw bytes** (review 5, F1). The diff is
   hashed as git printed it, never decoded: a diff with bytes that are
   not UTF-8 (a Latin-1 0xE9 in a tracked text file) no longer refuses
   the review. Add to `src/runtime/git.ts` a runner that returns stdout
   as raw bytes, beside `RunGit`, with the same environment and
   overrides as `pinnedGitWith`, stderr decoded and failures (a git
   that could not start, a signal, stderr that is not UTF-8) reported
   exactly as `startGit` reports them, and a non-zero exit returned
   with its stdout, as `RunGit` returns it. Both runners share the one
   `spawn` call at `git.ts:108`: the process gate
   (`test/runtime/git-process-gate.test.ts`) counts calls and stays
   unchanged, and no new process module is added. `git.ts` is at 250
   lines, the vendored skill's limit per module
   (`.claude/skills/readable-functional-code/typescript.md:13`), so
   factor the output handling into a Runtime module of its own if
   needed; the only process start stays in `git.ts`. The manifest
   (`uncommittedManifest`) records the diff's SHA-256 in place of its
   text: `{ diffSha256, untracked }`. The digest a dirty worktree
   records therefore differs from dogfood-17's for the same changes;
   v0.3.0 is unreleased, so no migration is needed, and the CHANGELOG
   line under "Unreleased" gives the digest's definition.
2. **An untracked file is recorded by its contents or the review is
   refused** (F2). When a listed untracked path reads as
   `EntryUnreadable` or `EntryAbsent`, the task review fails with a new
   typed error, `UncommittedEntryUnreadable { path, reason }` (`absent`
   for a missing one, the reader's reason otherwise), before it
   publishes or appends anything. A regular file stays its bytes'
   SHA-256 and executable bit, a link its text's SHA-256, and any other
   kind `other`, as today.
3. **One HEAD for the whole observation** (F3), on both paths (owner,
   2026-12-03). The tracked diff names the revision the worktree check
   returned, not `HEAD` (`git diff ... <head> --`). After the
   observation's last read (after `git status` on a clean worktree,
   after the last untracked entry on a dirty one), it reads HEAD again
   (`git rev-parse --verify HEAD` through the same pinned runner) and
   fails with a new typed error, `WorktreeHeadMoved { recorded, now }`,
   both decoded `Revision`s, when it is not that revision; nothing is
   published or appended. A `rev-parse` that exits non-zero fails with
   `GitCommandFailed`, and output that does not decode as a revision
   with the existing `rev-parse` decoder's failure
   (`src/format/rev-parse.ts`). Blind spot, to state in the module
   comment: a HEAD moved and moved back during the observation is not
   seen, nor is an index or file change that leaves HEAD as it was.
4. **The task's exact text in the brief** (F4). The task section of the
   task-review brief is the published copy's text exactly as decoded,
   trailing whitespace and final newlines included, followed by the
   brief's usual blank line before the next heading; only a copy of
   zero bytes is shown as `(empty)`. The existing refusals before
   publication stay: a brief holding a NUL
   (`TaskReviewBriefHasNul`) and one over 131071 bytes
   (`TaskReviewBriefTooLarge`), measured on the brief with the
   whitespace kept. The implement, review and correct briefs
   (`src/format/brief.ts`, `fileText`) do not change.
5. **The special-entry contract is today's** (F5). An untracked entry
   that the listing names and `lstat` shows is not a regular file or a
   link is recorded as `other` and never read; the entry reader's
   existing handling of a FIFO swapped in after `lstat` (opened
   without blocking, refused by `fstat`) stays. Git may not list a
   FIFO; that is in the input domain's "does not cover".
6. **Coverage is described, not widened** (F4; owner, 2026-12-03).
   Correct the comment on `WorktreeUncommitted`
   (`src/domain/task-review-events.ts:40-46`) and the module comments
   to the input domain's statement above.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A worktree whose tracked text file holds the byte 0xE9 is reviewed, and the intent's digest equals the SHA-256 of a manifest the test builds itself from the raw bytes of the same `git diff` run in the test. | A refusal (today's behavior). |
| Two injected diffs identical except for one non-UTF-8 byte give different digests. | Decoding leniently (U+FFFD) before hashing. |
| The raw runner returns git's stdout byte for byte, a multibyte character split across two chunks and a non-UTF-8 byte included; a non-zero exit returns its stdout and exit code; stderr that is not UTF-8, a git that could not start and a signal fail as `startGit`'s do (fake children, as `test/runtime/git-split-output.test.ts` builds them). | Decoding and re-encoding stdout. |
| The diff runs through the pinned runner: the recorded invocation has the pinned environment, the clean overrides, and the revision the worktree check returned. The test gives the worktree's creation base and its checked HEAD different revisions. | `HEAD`, or the creation base, in the argv. |
| An untracked file of mode 000 (the suite runs as a non-root user, as `test/runtime/git-repo.ts` relies on) fails with `UncommittedEntryUnreadable` naming its path and a reason; an injected reader returning `EntryAbsent` fails with reason `absent`; in both, nothing is published and nothing appended (the existing no-write assertions). | Hashing the failure, or refusing after `TaskReviewIntended`. |
| A listing injected with a real FIFO's path, over the production entry reader, gives the manifest entry `other`, and the test finishes. | An entry omitted from the manifest. |
| HEAD moved during a dirty observation: an injected runner answers `rev-parse` with the recorded revision until the last entry is read, then with another; the review fails with `WorktreeHeadMoved` carrying both, after the reads, nothing published or appended. The same for a clean worktree, the move after `git status`. | A HEAD check before `status` only, or none on the clean path. |
| A clean worktree records `WorktreeClean`, and the observation's whole argv trace is `status`, then `rev-parse`. | Running the dirty path's commands and discarding them. |
| Only the owner-execute bit of an untracked file changes: the digest changes. A link retargeted to a file with the same contents: the digest changes. Only the link's target file's contents change: the link's entry does not. A tracked binary file edited: the digest changes. | Hashing contents only, or following links. |
| A task copy ending in spaces and two newlines appears in the brief byte for byte, followed by `\n\n## Include files`; a zero-byte copy shows `(empty)`; a copy of only whitespace shows that whitespace. In Program, the published brief equals the launched argument, and its recorded digest is the SHA-256 of the published bytes. | `trimEnd`. |
| A task whose trimmed brief fits in 131071 bytes and whose brief with its trailing whitespace does not is refused with `TaskReviewBriefTooLarge`. | Measuring the trimmed text. |
| The implement, review and correct briefs are unchanged (`test/format/brief.test.ts`: its `implementBrief`, `reviewBrief` and `correctBrief` blocks at lines 82, 203 and 249, with the goldens they compare, pass unchanged). | — |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/task-review-events.ts`,
   `src/domain/worktree.ts`, `src/format/rev-parse.ts`, and their tests
   (`test/program/task-review.test.ts`,
   `test/program/task-review-fixtures.ts`,
   `test/format/task-review-brief.test.ts`, `test/runtime/git.test.ts`,
   `test/runtime/git-split-output.test.ts`,
   `test/runtime/git-process-gate.test.ts`).
3. Test-first: write each test and see it fail for the expected reason
   before the code. Run `bun run docs` and `bun run check`, the check
   commands the session configures. The full suite (`bun run test`)
   needs writable temporary directories and child processes the
   editing sandbox may refuse; the owner runs it after the step. Report
   which tests you saw fail first and which you could not run.
4. Documentation: the Program and Runtime READMEs where they describe
   the observation and the runner; the Format README's manifest
   (`src/format/README.md:114`, now `{ diffSha256, untracked }`);
   CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected:
  `test/format/task-review-brief.test.ts:64` (the task section now
  keeps trailing whitespace) and `:69`, which uses `" \n"` for
  `(empty)`: keep that title with a zero-byte fixture and add the
  whitespace-only case as its own test; `test/program/task-review.test.ts:167`,
  which passes for either text and is to be strengthened to the
  section followed by its next heading.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run (the prose gate's
  `git ls-files`) is theirs and allowed. Do not start `claude` or
  `codex`; never read or print a credential.
- Bash runs only the configured commands. Read and edit files in the
  worktree with Read, Edit and Write; a Bash refusal of such an action
  means use those tools. A refusal of the effect itself (a path outside
  the worktree, a protected path, a denied command's purpose) is a
  stop: quote it and stop. Do not delete files; list any file to delete
  in the handoff.

### Done when

`bun run docs` and `bun run check` pass, the owner's `bun run test`
passes, and every fact above has a test that fails on its
counterexample. The handoff lists every file changed, the new runner
and errors, each existing test changed and why, the tests seen failing
first, and anything you were unsure about.
