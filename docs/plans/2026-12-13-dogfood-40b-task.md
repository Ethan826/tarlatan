# Dogfood-40b: `tl account`

Superseded (owner, 2026-12-13): after its task review
(`mxmf88w4-l0iaoq`, 8 major, 2 minor) this task is split into
`2026-12-13-dogfood-40b1-task.md` (the walk) and
`2026-12-13-dogfood-40b2-task.md` (what justified each step), each with
its own task review. Kept for the record; do not run it.

## Task

The owner must be able to say why every file in a slice's diff changed,
and hand that account to someone else. Tarlatan records nearly
everything needed (each attempt's kept start and end trees, each logged
change, each restore, the digest of the findings file each correction
was given) but nothing turns it into that answer. After this task a
read-only command, `tl account`, prints for every path in a session's
diff each event that changed it, in log order, and what justified each,
with a self-check that the rows compose to the session's diff. The
owner ruled (2026-12-13) that every landed slice's record includes it.

Design: `docs/plans/2026-12-13-dogfood-40-convergence-design.md`,
revision 3, section "Dogfood-40", with its owner rulings; its two
adversarial reviews are beside it in `docs/plans/2026-12-13-dogfood-40/`
(`design-review-1.md`, `design-review-2.md`; their numbers are measured
on the live logs). The owner split dogfood-40 in two (2026-12-13): 40a, the
findings file contract, lands first; 40b, `tl account`, reads what it
makes possible. Dogfood-40a has landed (0.3.11): findings copies from that release on
follow the draft's shape.

Read the design note's dogfood-40 section and both reviews; then
`src/program/status.ts` and its reads (the lock-free read path this
reuses), `src/domain/kept-points.ts` and `kept-snapshots.ts` (kept
points and refs, `refs/tarlatan/<sessionId>/...`),
`src/domain/retry-events.ts` (`SnapshotKept`, restores),
`src/domain/change-events.ts` (`ChangeRecorded`),
`src/domain/session-events.ts` (`HandoffApproved`),
`src/features/standing-gate.ts` (`lineAttempts`),
`src/program/path-changes.ts` (`pathChangesBetween`), and dogfood-40a's
findings parser.

Prior art: a provenance trace over an append-only event log, read by
replaying it (event sourcing; the log already is one); `git diff-tree`
with rename detection (`-M`) for each link.

### Input domain

Sessions open or closed; with and without uncommitted work at open; with
retries and back-ups (dogfood-25's `mxddt3jd` logged a change, backed up
over it and logged it again); with logged changes between and during
steps; with a kept tree git no longer has (a finished close deletes kept
refs); corrections given draft-shaped copies, free-form copies from
before 40a, and copies under older names; landed with `--to` on a branch
that moved (dogfood-38 landed `eec0031` after others' commits).

Out of scope (do not build): any new event or log format change;
anything written by `tl account`; a scope alarm (owner: none in
dogfood-40); settlement, exit, budget, urgency and scope (dogfood-41).

### Rulings for this task (do not reopen)

1. **The walk (design, "What it prints"; review 2 B2).** One chain:
   every event that sets the tree, in log order: `SnapshotKept` at open,
   at each attempt's start and end, and at each logged change, and each
   restore by a retry or a back-up (the tree it restored). Each link is
   the diff of two consecutive trees, `git diff-tree -r -z -M`, one row
   per path, with the row kinds of the design's table. The rows of a
   path are printed in order. After the walk, the account checks that
   the composition of every link equals `diff-tree` from the base
   commit to the final tree, path by path, and prints the result; a
   mismatch is printed, never hidden. The empty blob is never paired as
   a rename.
2. **Justification (design, "What justified each step").** A
   correction's findings come from the copy whose SHA-256 its
   `HandoffApproved` records, found by digest among the state
   directory's `*.findings.md` files (review 2 I7), verified, and parsed
   by dogfood-40a's contract (`findingsFileParts` in
   `src/format/findings-file.ts`, judged against the corrected review's
   findings by `src/features/findings-file-judged.ts`); a copy that does
   not satisfy it is printed whole as "free-form" (every copy written
   before 0.3.11), a missing one as missing. A finding a correction answered reads "answered by
   correction N; not overruled; no settlement recorded", or "overruled"
   with its ruling; never "open" (review 2 B4). Per correction, each
   path is listed with the answered finding ids whose `file` names it
   (trailing `:<digits>` removed; a directory as a prefix). No alarm.
3. **`--to <rev>` (review 2 B3).** Compares the landed commit's own diff
   (`rev^..rev`) with the session's final tree, path by path: a path
   that commit changes that the session did not, or changed to other
   content, is "landed, not in the session"; nothing else is.
4. **Missing trees (review 2 I2).** A kept tree whose object git does
   not have is a row "tree missing", and the links on either side of it
   are not computed; never an empty diff.
5. **Read-only (review 2 I8).** The account reads the log, the state
   directory and git objects only, through the read path `status` uses:
   no lock, no ledger settle, no snapshot, no ref written, no file
   published. For an open session it says the worktree was not
   compared and shows a running step as running.
6. **Output.** Program builds a structured account (Domain types);
   Format renders it as Markdown, which the CLI prints; `--json` prints
   the structured form. The header states the session, the base, the
   final tree, the self-check, and the blind spots: ignored and excluded
   files, anything outside the snapshots, case-only renames on a
   case-insensitive file system.
7. **Documentation.** `src/program/README.md`, `src/format/README.md`,
   `src/features/README.md` and `src/domain/README.md` where the modules
   are; `docs/how-it-works.md` (the account); CHANGELOG under
   "Unreleased". A patch release: no log format change.
8. **Who runs what (as dogfood-39 ruling 8).** The implementer writes
    every test and runs only `bun run docs`, `bun run check` and `rg`.
    The coordinator runs the full suite, the base run on the release
    before this one, the mutations, and the account against the live logs
    read-only (dogfood-37, 38, 39 and skills' semver-gate), recording
    each self-check. No live client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| rows for implementer, correction, logged change, restore, present at open, between steps, during review, tree missing, each from a constructed session; the self-check passes on each and fails, printed, on a constructed mismatch. | A walk that uses each step's own start and end (double counts an edit made during a review); a restore with no row; a missing tree shown as an empty diff. |
| dogfood-25's log-change, back-up, log-again sequence (a fixture shaped like `mxddt3jd`) gives one row per tree change and a passing self-check. | Two rows for one change, or none for the restore. |
| a correction's answered findings from a draft-shaped copy; a free-form copy printed whole; a copy found under an older name by digest; a missing copy shown missing; a finding answered and not overruled never printed as open. | "open" for an answered finding; a copy matched by name, not digest. |
| `--to` on a landed commit whose parent is not the session's base marks only that commit's own extra paths. | Paths of other commits on the branch blamed. |
| read-only: a run against an open session's state leaves the log, the ledger, the state directory and the refs byte-identical. | Any write, lock or settle. |
| `--json` and Markdown render the same account. | Two code paths that can disagree. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`.
2. Read the design note, both reviews and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep every file
   under 250 lines; this is several modules (Features: the chain and the
   self-check, pure and total; Format: the renderer; Program: the reads;
   Facade: the command).
4. Documentation (ruling 7).
5. The coordinator (ruling 8), with mutations: the walk using each
   step's own trees; the restore row dropped; a missing tree as empty;
   the self-check always passing; copies found by name; "open" for an
   answered finding; `--to` comparing whole trees; any write.

### Rules

As dogfood-39's Rules: no change to lint configuration, check scripts,
`package.json`, `bun.lock` or CI; no deleted or loosened assertion; TSDoc
on every export; no casts or lint-disable comments; no commits, no `git`
but `status` and `diff`; no `claude`, `codex` or `tl`; Bash runs only
`bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new
  behavior or regression guard, with any base stub listed.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Practice for this session (owner, 2026-12-11)

After the three-session convergence practice; the owner decides then
whether it continues.
