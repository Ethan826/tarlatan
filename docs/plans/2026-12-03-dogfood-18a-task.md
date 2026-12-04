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
`tl task review` (runs `task-review.mx8cc8gp-6fl4et` and
`task-review.mx8ckq6b-4bnm9d`); the owner's answers are rulings 5 to 7
below. The dogfood-17 record (R4) and the 2026-12-03 record amend the
design where it lists HEAD alone in the intent and omits the
observation from the launch protocol.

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

What the record does not cover (ruling 6; state it, do not fix it):
changes git does not report at all (a `skip-worktree` or
`assume-unchanged` entry); a change `status` reports that the net diff
omits (a staged change edited back to HEAD in the working tree: the
worktree is recorded dirty, with a digest that does not show it);
entries git does not list; the kind and contents of special entries
(each is recorded as `other`); and files written while they are read.
Equal digests mean equal manifests: the same raw net diff and the same
listed untracked paths, each with the same recorded description.
`WorktreeClean` means `git status` printed nothing. Neither proves two
reviewers saw the same files. The final HEAD read covers the
observation only; Codex launches afterwards, on the live worktree.
Git's path output (`status`, the untracked listing) is still decoded
as strict UTF-8, so a path that is not UTF-8 still refuses the review;
only the tracked diff is read as bytes.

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
   typed error, `UncommittedEntryUnreadable { path, reason }`: `path`
   relative to the worktree, as git listed it and as the manifest
   records it; `reason` `absent` for a missing one, the reader's reason
   exactly otherwise. It fails before it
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
   (`decodeRevParseRevision`, `src/format/rev-parse.ts:58`) with
   `GitOutputUndecodable { args, reason }`, the command's arguments and
   the decoder's message, as `src/program/handoff-git.ts:71-76` maps
   it. Blind spot, to state in the module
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
   Correct the comments on `WorktreeClean` and `WorktreeUncommitted`
   (`src/domain/task-review-events.ts:33-55`), the Domain README where
   it describes them, and the module comments to the input domain's
   statement above.
7. **Test evidence as in dogfood-17** (owner, 2026-12-03). The
   implementer writes each test before its code but cannot run Vitest:
   the session's check commands are `bun run docs` and `bun run check`.
   The owner runs the full suite after each step, and each reviewer
   judges by reading whether a test fails on its counterexample.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| A worktree whose tracked text file holds the byte 0xE9 and one untracked file is reviewed, and the intent's digest equals the SHA-256 of a manifest the test builds itself: the diff's bytes from its own `git diff` run (Node's `spawnSync` with no encoding, as test code may, asserting they contain 0xE9), and the JSON written by hand with the untracked `[path, content]` pair. | A refusal (today's behavior); hashing the diff alone; a manifest of the wrong shape. |
| Two injected diffs identical except for one byte, 0xFE in one and 0xFF in the other, give different digests. | Decoding leniently (both become U+FFFD) before hashing. |
| The raw runner returns git's stdout byte for byte, a multibyte character split across two chunks and a non-UTF-8 byte included, and decodes a stderr whose character is split across chunks; a non-zero exit returns its stdout and exit code; stderr that is not UTF-8, a git that could not start and a signal fail with the same full `GitCommandFailed` payloads `startGit` gives (fake children, as `test/runtime/git-split-output.test.ts` builds them). | Decoding and re-encoding stdout; dropping stdout on a non-zero exit; ignoring undecodable stderr; losing a failure's diagnostics. |
| The diff and the final `rev-parse` run through the pinned runner: each recorded invocation's whole environment, working directory and argv equal what `pinnedGitWith` gives for the recorded identity, with the clean overrides and, for the diff, the revision the worktree check returned. The test gives the worktree's creation base and its checked HEAD different revisions. | `HEAD` or the creation base in the argv; an unpinned runner; an extra variable or a missing override. |
| An untracked file of mode 000 (the suite runs as a non-root user, as `test/runtime/git-repo.ts` relies on) fails with `UncommittedEntryUnreadable` naming its relative path; an injected reader returning `EntryUnreadable` with a distinctive reason fails with exactly that reason; one returning `EntryAbsent` fails with reason `absent`; in each, nothing is published, nothing appended and nothing launched (the existing assertions on publications, the whole log and launches). | Hashing the failure; a generic reason; refusing after `TaskReviewIntended`. |
| A listing injected with a real FIFO's path, over the production entry reader, gives the manifest entry `other`, the FIFO is never opened (a writer opened on it without blocking finds no reader: `ENXIO`), and the test finishes. | An entry omitted from the manifest; opening the FIFO without blocking and then recording `other`. |
| HEAD moved during a dirty observation with two untracked entries: an injected runner answers `rev-parse` with the recorded revision until the second entry is read, then with another; the review fails with `WorktreeHeadMoved` carrying both revisions, nothing published, appended or launched. The same for a dirty worktree with no untracked entry, and for a clean one, the move after `git status`. A `rev-parse` exiting non-zero fails with `GitCommandFailed`, and one printing a line that is not a revision with `GitOutputUndecodable`, each with nothing published, appended or launched. | A HEAD check before `status` or before the last entry; none on the clean path. |
| A clean worktree records `WorktreeClean`, and the observation's whole argv trace, captured at the observation's own runner, is `status`, then `rev-parse`. | Running the dirty path's commands and discarding them. |
| Only the owner-execute bit of an untracked file changes: the digest changes. A link retargeted to a file with the same contents: the digest changes. Only the link's target file's contents change: the link's manifest entry is the same. Two different edits of one tracked binary file against the same base: the digests differ. | Hashing contents only; following links; a diff without `--binary`, which prints only that the binary file differs. |
| A task copy ending in spaces and two newlines appears in the brief byte for byte, followed by `\n\n## Include files`; a zero-byte copy shows `(empty)`; a copy of only whitespace shows that whitespace; a copy of only a byte order mark shows that mark, not `(empty)`. In Program, the published brief equals the launched argument, and its recorded digest is the SHA-256 of the published bytes, computed by the test. | `trimEnd`; a decoder that drops the mark. |
| A task with multibyte characters whose brief is exactly 131071 bytes is reviewed and one whose brief is 131072 bytes is refused with `TaskReviewBriefTooLarge`, where the trailing whitespace is what crosses the limit; the existing NUL refusal test still passes. | Measuring the trimmed text; counting characters; an off-by-one limit. |
| The implement, review and correct briefs are unchanged, for a task with trailing whitespace (`test/format/brief.test.ts`: its `implementBrief`, `reviewBrief` and `correctBrief` blocks at lines 82, 203 and 249, with the goldens they compare, pass unchanged). | Changing the shared `fileText` so they keep trailing whitespace too. |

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
3. Test-first (ruling 7): write each test before the code it covers.
   Run `bun run docs` and `bun run check`, the session's check
   commands; you cannot run Vitest, and the owner runs the full suite
   after the step. Put new cases in focused test files; the 250-line
   limit applies to tests as well.
4. Documentation: the Program and Runtime READMEs where they describe
   the observation and the runner; the Format README's manifest
   (`src/format/README.md:114`, now `{ diffSha256, untracked }`);
   CHANGELOG lines under "Unreleased".

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: `realUncommitted`
  (`test/program/task-review-fixtures.ts:34`) and the existing
  dirty-worktree tests that use it (`test/program/task-review.test.ts:639-700`,
  `dirtyWorktree` and the block "task review of a worktree with
  uncommitted changes"), which now pass the checked revision; `test/runtime/git-split-output.test.ts`'s import of
  `readGitChild` if it moves;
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
and errors, each existing test changed and why, and anything you were
unsure about.
