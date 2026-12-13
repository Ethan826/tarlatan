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
the session's diff. It accounts the common case only, and refuses to
guess at the rest: any event or state outside the supported set stops
the walk with a row that names it, and the account exits nonzero
(owner, 2026-12-13, after this task's first review found more recovery
states). Later slices widen the supported set one state at a time.
Dogfood-40b2 then adds what justified each step.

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

Supported: sessions open or closed, named or the default; with and
without uncommitted work at open; attempts (implement, correct, review)
finished with kept start and end trees; logged changes, between steps or
while a review ran; completed retries and back-ups (`StepRetried`,
`BackedUp`), including one that ends the session and a back-up over a
logged change (dogfood-25's `mxddt3jd`); renames, mode-only changes, the
empty blob, a path changed and changed back; a gap between one kept tree
and the next start.

Unsupported, each a row that stops the walk: a restore requested with no
result, with an incomplete or unverified result, or with more than one
result; a step the owner ended (`StepEndedByOwner`), retried or not; an
attempt with an `Intended` and no `Finished`; a finished attempt with no
kept end tree; a kept tree whose object git does not have; a read that
fails or does not decode; a gitlink (mode 160000).

Out of scope (do not build): justification of steps, including which
earlier session or commit left the work present at open (dogfood-40b2);
widening the supported set; any new event or log format change;
anything written by `tl account`; a scope alarm.

### Rulings for this task (do not reopen)

1. **Which session (task review F2).** `tl account [--session <id>]`:
   the named session; by default the open session, else the session
   closed last in log order. A named id the log does not hold is refused
   with a new refusal, `SessionUnknown`.
2. **The chain (task review F2; second review F3, F5).** Every event
   that sets the session's tree, in log order: `SnapshotKept` at open,
   at each attempt's start and end, and at each logged change; and each
   completed restore (`StepRetried`, `BackedUp`), paired to its request,
   setting the tree it restored. Each link is the difference between
   two consecutive trees. Where a link's start differs from the
   previous link's end, the difference is a row "between steps,
   unlogged". The final tree is the last tree the chain reaches, a
   restore's included, so a restore that ends the session is the end.
   The self-check compares the composition of every link with
   base-to-final at the level of content (each path's final object id
   and mode), not path names, and prints its result. Consecutive kept
   trees whose `excludeDigest` differs add a row "exclude rules
   changed", which is supported.
3. **Unsupported, fail closed (owner, 2026-12-13; second review F4,
   F6).** At the first event or state the input domain lists as
   unsupported, the walk stops with a row "unsupported: <what>, at
   <event position or op>", the rows before it stand, no self-check is
   claimed, and the account exits with its incomplete status (ruling
   7). A missing object, a failed read and an undecodable read are
   three distinct reasons, never folded into each other or into an
   empty diff.
4. **The git read (F7; second review F6).** A new read,
   `git diff-tree -r -z --raw --no-abbrev -M`, decoded in Format, that
   keeps both modes, both full object ids, the status and, for a rename,
   both paths, each path as the bytes git prints between NULs. The empty
   blob is never paired as a rename; a mode-only change is a row; a
   gitlink is unsupported (ruling 3). `pathChangesBetween` and its tested
   callers are unchanged.
5. **Read-only (F6).** The account reuses `readLog` and nothing else of
   `status`: no ledger, no client home, no worktree read, no lock, no
   settle, no snapshot. Git is read with commands that write no object
   and no ref. A test runs the account against a session's log and
   repository and shows the log file and its `-wal`, the state directory
   but `-shm`, and the refs byte-identical afterwards: SQLite's `-shm`
   coordination file is excepted, as the owner ruled for `status` (B11;
   `test/program/production-status-findings.test.ts:9`); second review
   F1. A test also shows the account never calls the ledger, client
   home or worktree reads (second review F8). For an open session it
   says the worktree was not compared.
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
   self-check, an unsupported row). Landing a slice whose account is
   incomplete needs the owner's OK, recorded in the slice's record;
   `docs/coordinating.md` says so, and that the landing coordinator runs
   `tl account --session <id>` after the session closes and before the
   slice lands, and puts the output in the record with any such OK
   (F10; second review F10). This slice's own session is the first
   captured this way, by the coordinator, with the release built from
   it.
8. **Documentation.** `src/program/README.md`, `src/format/README.md`,
   `src/features/README.md`, `src/domain/README.md`,
   `src/facade/README.md`, `docs/how-it-works.md`,
   `docs/coordinating.md`; CHANGELOG under "Unreleased". A patch
   release: no log format change. The handoff names the gates it ran:
   the layer boundaries, the size and line limits, the CLI size and exit
   gates, the diagram, TypeDoc and the READMEs (F8; second review F9). A
   new closed vocabulary (the row kinds, the unsupported reasons) is
   registered where the vocabulary rules require, with the fixture
   counts those rules fix updated to match; that is the one lint-side
   change allowed.
9. **Who runs what (F1).** The implementer writes every test and runs
   only `bun run docs`, `bun run check` and `rg`. The coordinator
   provides and checks before dispatch `node_modules`, Bun 1.4.5 and
   `python3` on `PATH`, readable git metadata of the linked worktree
   (the prose gate runs `git ls-files`), and writable `src/`, `test/`,
   `docs/`, `CHANGELOG.md` and `site/`; and for its own live-log run, the
   configurations, state directories and repositories of the sessions
   named below, read-only, with each session's id and expected exit
   recorded before the run (second review F2).
   The coordinator runs the full suite, the base run on the session's
   base revision with the stubs the handoff lists (every guard passes;
   every new test fails at a named assertion), the mutations (each kill
   at an assertion), and the account read-only against the live logs of
   dogfood-25, 37, 38, 39 and 40a and skills' semver-gate, recording each
   self-check, any unsupported row and the exit status. No live client
   run.

### Tests (each fact with a counterexample it must not pass)

Each row drives `tl account` through the CLI as well as its parts, and
asserts exact event identity (positions or op ids), path transitions and
the exit status, not counts (second review F7, F8).

| Fact | Counterexample |
|---|---|
| Default selection is the open session, else the one closed last; `--session` names one; an unknown id is `SessionUnknown`. Fixtures with two closed sessions and one open. | The first session; a silent empty account. |
| A constructed session gives exactly, in order and by op: present at open, implementer, a logged change, a completed back-up's restore, correction, changed during review, between steps unlogged; the self-check passes; exit 0. | Each step's own start and end used (an edit during a review counted twice); a restore with no row; rows compared by count. |
| Dogfood-25's sequence (change logged, backed up over, logged again; a fixture shaped like `mxddt3jd`) gives one row per tree change, in order, with each path's before and after. | Two rows for one change, none for the restore. |
| A completed restore that ends the session: the final tree is the restored one, the self-check passes against it, exit 0. | The last kept point used as the final tree. |
| Each unsupported case of the input domain (restore with no result, incomplete, unverified, two results; owner-ended step, then retried; running attempt; no kept end tree; missing object; failed read; undecodable read; gitlink) stops the walk with its own reason at the right position, keeps the rows before it, and exits nonzero. | One reason for all; a missing object as an empty diff; walking past it; exit 0. |
| The self-check fails, printed and exit nonzero, when a link is altered so paths match but one path's content differs, and when only a mode differs. | A path-name comparison. |
| Raw read: full 40-character ids; a rename shows both paths; a mode-only change is a row; two empty files are not paired; a file name with a space and a newline round-trips; a path changed and changed back shows both rows; an `excludeDigest` change is a row. | Abbreviated ids; `--no-renames`; pairing by the empty blob; net-zero history dropped. |
| Read-only: the log and `-wal`, the state directory but `-shm`, and the refs are byte-identical after a run on an open session; no ledger, client-home or worktree read is called. | Any write, lock, settle or forbidden read. |
| `--json` and Markdown come from one structure: every row kind and every unsupported reason in a fixture appears in both, field for field. | A renderer that omits a row kind the other shows. |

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
   tree; the last kept point as the final tree; walking past an
   unsupported event; one reason for every unsupported case; a missing
   object as empty; the self-check comparing paths only, or ignoring
   modes, or always passing; abbreviated ids; `--no-renames`; the empty
   blob paired; exit 0 on an incomplete account; a forbidden read; any
   write.

### Rules

As dogfood-40a's Rules: no change to lint configuration (but ruling
8's vocabulary registration), check scripts, `package.json`, `bun.lock`
or CI; no deleted or loosened assertion;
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

### Task reviews (2026-12-13)

The first review was of dogfood-40b (`mxmf88w4-l0iaoq`); see the
introduction. The second, of this task (`mxmfgrk6-3hwf0h`, 6 major, 4
minor), found mostly further recovery states. By the owner's round rule
the coordinator stopped and brought a revision: the owner bounded the
task to the common case and made everything else fail closed (ruling 3).
F1: the `-shm` exception of the owner's ruling on B11 (ruling 5). F2:
the preflight and live-run inputs (ruling 9). F3: the final tree is the
chain's last (ruling 2). F4 and F6: unsupported and distinct (rulings 3
and 4). F5: the unlogged gap row (ruling 2); the earlier session behind
work present at open is dogfood-40b2's. F7 and F8: the Tests rows. F9:
the gates and the vocabulary registration (ruling 8). F10: capture
(ruling 7).
