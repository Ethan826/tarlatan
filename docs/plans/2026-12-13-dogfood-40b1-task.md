# Dogfood-40b1: `tl account`, the walk

## Task

The owner must be able to say why every file in a slice's diff changed,
and hand that account to someone else (owner, 2026-12-12 and 13).
Tarlatan keeps every tree a session passes through (`SnapshotKept` at
open, at each attempt's start and end, at each logged change) and
records each restore, but nothing turns them into an account of the
diff. After this task a read-only command, `tl account`, walks one
chain of a session's tree events in log order and prints, for every path,
each event that changed it, with a self-check that the rows compose to
the session's diff. Dogfood-40b2 then adds what justified each step.

Design: `docs/plans/2026-12-13-dogfood-40-convergence-design.md`,
revision 3, section "Dogfood-40", with its owner rulings, and its two
adversarial reviews beside it in `docs/plans/2026-12-13-dogfood-40/`.
The owner split dogfood-40b in two (2026-12-13) after its task review
(`mxmf88w4-l0iaoq`, 8 major, 2 minor) showed a specification too large
for one slice; this half answers that review's F1, F2, F6, F7, F8, F9
and F10.

Read the design note and both reviews; then `src/domain/kept-points.ts`
and `kept-snapshots.ts` (kept points and refs), `src/domain/retry-events.ts`
(`SnapshotKept` with `excludeDigest`; `RetryRequested` with `StepRetried`,
`RetryIncomplete` or `RetryUnverified`; `BackUpRequested` with
`BackedUp`, `BackUpIncomplete` or `BackUpUnverified`),
`src/domain/change-events.ts` (`ChangeRecorded`),
`src/domain/step-events.ts` (`Intended`, `Finished`),
`src/features/standing-gate.ts` (`lineAttempts`),
`src/program/command-start.ts` (`readLog`, the version-checked log
read), `src/program/status.ts` (to see what it reads that this must not),
and `src/program/path-changes.ts` (`pathChangesBetween`, which drops
object ids and modes).

Prior art: a provenance trace over an append-only event log, read by
replaying it (event sourcing); `git diff-tree --raw -M` for each link.

### Input domain

Sessions open or closed, named or the default; with and without
uncommitted work at open; with retries and back-ups requested and
completed, incomplete or unverified (dogfood-25's `mxddt3jd` logged a
change, backed up over it and logged it again); with logged changes
between steps and while a review ran; an attempt still running; a
finished attempt with no kept end tree; a kept tree whose object git no
longer has (a finished close deletes kept refs); renames, mode-only
changes, the empty blob, a path changed and changed back.

Out of scope (do not build): justification of steps (dogfood-40b2);
any new event or log format change; anything written by `tl account`;
a scope alarm.

### Rulings for this task (do not reopen)

1. **Which session (task review F2).** `tl account [--session <id>]`:
   the named session; by default the open session, else the session
   closed last in log order. A named id the log does not hold is refused
   with a new refusal, `SessionUnknown`.
2. **The chain (F2).** Every event that sets the session's tree, in log
   order: `SnapshotKept` at open, at each attempt's start and end, and at
   each logged change; and each restore paired to its request, a
   completed one (`StepRetried`, `BackedUp`) setting the tree it
   restored, an incomplete or unverified one a row of its own that sets
   nothing. Each link is the difference between two consecutive trees.
   The final tree is resolved on its own, as the tree of the last kept
   point in log order, and the self-check compares the composition of
   every link with base-to-final at the level of content (each path's
   final object id and mode), not path names.
3. **States (F2).** A finished attempt with no kept end tree is a row
   "end tree not kept", and the chain resumes at the next kept tree; an
   attempt with an `Intended` and no `Finished` is a row "running"; a
   kept tree whose object git does not have is a row "tree missing",
   and the links on either side of it are not computed, never shown as
   an empty diff. Consecutive snapshots whose `excludeDigest` differs
   add a row "exclude rules changed".
4. **The git read (F7).** A new read, `git diff-tree -r -z --raw -M`,
   decoded in Format, that keeps both modes, both object ids, the status
   and, for a rename, both paths. `pathChangesBetween` and its tested
   callers are unchanged. The empty blob is never paired as a rename; a
   mode-only change is a row.
5. **Read-only (F6).** The account reuses `readLog` and nothing else of
   `status`: no ledger, no client home, no worktree read, no lock, no
   settle, no snapshot. Git is read with commands that write no object
   and no ref. A test runs the account against a session's log and
   repository and shows the log file, its `-wal` and `-shm` files when
   present, the state directory and the refs byte-identical afterwards.
   For an open session it says the worktree was not compared.
6. **Output (F8).** Program builds a structured account (Domain types);
   Format renders it as Markdown; `--json` prints the structured form;
   both come from one structure. The header states the session, the
   base, the final tree, the self-check's result, and the blind spots
   (ignored and excluded files, anything outside the snapshots, case-only
   renames on a case-insensitive file system). The facade's usage and
   `src/facade/README.md`, which today limits JSON output to `next` and
   `task status`, name the command.
7. **Exit status (owner, 2026-12-13; F10).** The account always prints
   in full. It exits 0 when the self-check passes and every link was
   computed; otherwise with a distinct nonzero status, named in the
   docs, so an incomplete or inconsistent account cannot pass silently
   (a running attempt, an end tree not kept, a tree missing, a failed
   self-check). Landing a slice whose account is incomplete needs the
   owner's OK, recorded in the slice's record; `docs/coordinating.md`
   says so, and that the landing coordinator captures the account into
   the record (F10).
8. **Documentation.** `src/program/README.md`, `src/format/README.md`,
   `src/features/README.md`, `src/domain/README.md`,
   `src/facade/README.md`, `docs/how-it-works.md`,
   `docs/coordinating.md`; CHANGELOG under "Unreleased". A patch
   release: no log format change. The handoff carries the boundary,
   size, diagram and documentation gates it ran (F8).
9. **Who runs what (F1).** The implementer writes every test and runs
   only `bun run docs`, `bun run check` and `rg`. The coordinator
   provides and checks before dispatch `node_modules`, Bun 1.4.5 and
   `python3` on `PATH`, readable git metadata of the linked worktree,
   and writable `src/`, `test/`, `docs/`, `CHANGELOG.md` and `site/`.
   The coordinator runs the full suite, the base run on the session's
   base revision with the stubs the handoff lists (every guard passes;
   every new test fails at a named assertion), the mutations (each kill
   at an assertion), and the account read-only against the live logs of
   dogfood-25, 37, 38, 39 and 40a and skills' semver-gate, recording each
   self-check and exit status. No live client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Default selection is the open session, else the last closed; `--session` names one; an unknown id is `SessionUnknown`. | The first session; a silent empty account. |
| For a constructed session the rows are exactly, in order: present at open, implementer, a logged change, a completed back-up's restore, correction, changed during review; the self-check passes. | A walk using each step's own start and end (an edit during a review counted twice); a restore with no row; rows compared by count. |
| Dogfood-25's sequence (change logged, backed up over, logged again; a fixture shaped like `mxddt3jd`) gives one row per tree change in that order. | Two rows for one change, none for the restore. |
| An incomplete or unverified restore is its own row and sets no tree. | A requested restore treated as done. |
| A running attempt, an end tree not kept, a tree missing: each its row, the adjacent links not computed, exit nonzero. | A missing tree shown as an empty diff; exit 0. |
| The self-check fails, printed and exit nonzero, when a link is altered so paths match but one path's final content differs. | A path-name comparison that passes it. |
| A rename shows both paths; a mode-only change is a row; two empty files are not paired; a path changed and changed back shows both rows. | `--no-renames` output; a pairing by the empty blob; net-zero history dropped. |
| Read-only: the log, `-wal`, `-shm`, state directory and refs are byte-identical after a run on an open session. | Any write, lock or settle. |
| `--json` and Markdown come from one structure: a fixture row present in one is present in the other, field for field. | A renderer that omits a row kind the other shows. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`.
2. Read the design note, both reviews and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep every file
   under 250 lines: Features holds the chain and the self-check, pure
   and total; Format the raw diff decoder and the renderer; Program the
   reads; Facade the command.
4. Documentation (ruling 8).
5. The coordinator (ruling 9), with mutations: each step's own trees
   used; the restore row dropped; an incomplete restore setting the
   tree; a missing tree as empty; the self-check comparing paths only;
   the self-check always passing; `--no-renames`; the empty blob paired;
   exit 0 on an incomplete account; any write.

### Rules

As dogfood-40a's Rules: no change to lint configuration, check scripts,
`package.json`, `bun.lock` or CI; no deleted or loosened assertion;
TSDoc on every export; no casts or lint-disable comments; no commits, no
`git` but `status` and `diff`; no `claude`, `codex` or `tl`; Bash runs
only `bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new
  behavior or regression guard, with any base stub listed.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Practice for this session (owner, 2026-12-13)

The convergence practice continues by hand until dogfood-41, with the
owner's round rule: after the first gate, a minor-only review is
overruled and carried, a nit never earns a round, any further round
needs the owner except one to sweep a cause's third instance, and past
about ten rulings or with new-domain majors the coordinator brings the
owner a task revision.
