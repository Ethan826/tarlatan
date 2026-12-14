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

Supported (owner, 2026-12-13, after the task's third review): sessions
open or closed, named or the default; with and without uncommitted work
at open; attempts (implement, correct, review) finished with kept start
and end trees; a review whose end tree differs from its start; logged
changes whose recorded `from` is the chain's tree at that point; renames
(followed by an edit or a deletion too), mode-only changes, the empty
blob, a path changed and changed back; a gap between one kept tree and
the next start. With no restore supported, no attempt is withdrawn, so
the session's attempts in log order are its line.

Unsupported, each a row that stops the walk: any retry or back-up
request or result (every retry `tl` admits follows a step the owner
ended, `src/features/command-rules-restore.ts:183`, and a restore's
result names no request, so neither can be accounted soundly yet); a
step the owner ended (`StepEndedByOwner`); an attempt with an `Intended`
and no `Finished`; a finished attempt with no kept end tree; a logged
change whose recorded `from` is not the chain's tree (a change recorded
from the session's current tree after a review that moved it,
`src/program/change.ts:188`); a kept tree whose object git does not
have; a git read that fails or does not decode; a path whose bytes are
not UTF-8; a gitlink that changes (an unchanged one appears in no diff
and needs no row).

Out of scope (do not build): justification of steps, including which
earlier session or commit left the work present at open (dogfood-40b2);
restores and owner-ended steps (a later slice); any new event or log
format change; anything written by `tl account`; a scope alarm.

### Rulings for this task (do not reopen)

1. **Which session (task review F2).** `tl account [--session <id>]`:
   the named session; by default the open session, else the session
   closed last in log order. A named id the log does not hold is refused
   with a new refusal, `SessionUnknown`.
2. **The chain (task reviews: 40b F2; second F3, F5; third F3).**
   Every event that sets the session's tree, in log order: `SnapshotKept`
   at open, at each attempt's start and end, and at each logged change.
   Each link is the difference between two consecutive trees: for an
   attempt, its kept start and end; for a logged change, the chain's tree
   before it and the change's kept tree, after checking that the
   change's recorded `from` is that chain tree (ruling 3 otherwise).
   Where a link's start differs from the previous link's end, the
   difference is a row "between steps, unlogged". The final tree is the
   last tree the chain reaches. The self-check compares the composition
   of every link with base-to-final at the level of content (each path's
   final object id and mode), not path names, and prints "passed",
   "failed" or "not run" (when the walk stopped). Consecutive kept trees
   whose `excludeDigest` differs add a supported row "exclude rules
   changed".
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
   changed gitlink and a path that is not UTF-8 are unsupported (ruling
   3). Paths are read through the byte runner (`src/runtime/git-child.ts`)
   and decoded strictly, so two names that differ in bytes never collapse
   into one; the JSON and Markdown output write each path reversibly
   (JSON string escapes; in Markdown, each control character as
   `\u{..}`, as elsewhere in `tl`). `pathChangesBetween` and its tested
   callers are unchanged (third review F6).
5. **Read-only (F6).** The account reuses `readLog` and nothing else of
   `status`: no ledger, no client home, no worktree read, no lock, no
   settle, no snapshot. Git is read with commands that write no object
   and no ref. A test runs the account against a session's log and
   repository and shows the log file and its `-wal`, the state directory
   but `-shm`, and the refs byte-identical afterwards: SQLite's `-shm`
   coordination file is excepted, as the owner ruled for `status` (B11;
   `test/program/production-status-findings.test.ts:9`); second review
   F1. Because a git object can be written without a ref, the test also
   lists the repository's object directory and packs before and after,
   and the account's capabilities are spied so that no lock, ledger,
   client-home or worktree read is called; it runs while another
   process holds the project lock, without waiting (third review F7).
   The log is read with `readLog`, whole: an event that does not decode
   fails the account with the log's own error on stderr and no rows,
   exit as any failed command (third review F4). For an open session it
   says the worktree was not compared.
6. **Output (F8).** Program builds a structured account (Domain types);
   Format renders it as Markdown; `--json` prints the structured form;
   both come from one structure. The header states the session, the
   base, the final tree, the self-check's result, and the blind spots
   (ignored and excluded files, anything outside the snapshots, case-only
   renames on a case-insensitive file system). The facade's usage and
   `src/facade/README.md`, which today limits JSON output to `next` and
   `task status`, name the command.
7. **Exit status (owner, 2026-12-13; F10; third review F8).**
   `SessionUnknown`, and `NoSessionToAccount` for a log with no session,
   are refusals, printed and exited as every refusal is
   (`src/facade/cli-print.ts`). Otherwise the account always prints in
   full on stdout; a header field not known before the walk stopped
   prints as "unknown". It exits 0 when the self-check passes and every link was
   computed; otherwise with a distinct nonzero status, a named constant
   in the facade, documented, so an incomplete or inconsistent account cannot pass silently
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
   counts those rules fix updated to match: `eslint.rules.vocabularies.js`,
   `lint-fixtures/src/features/bare-names.ts`,
   `test/lint/fixture-expectations.ts` and `test/lint/fixtures.test.ts`
   as those rules name them; that is the one lint-side change allowed
   (third review F1).
9. **Who runs what (F1).** The implementer writes every test and runs
   only `bun run docs`, `bun run check` and `rg`. The coordinator
   provides and checks before dispatch `node_modules`, Bun 1.4.5 and
   `python3` on `PATH`, readable git metadata of the linked worktree
   (the prose gate runs `git ls-files`), and writable `src/`, `test/`,
   `docs/`, `CHANGELOG.md`, `site/`, `lint-fixtures/` and
   `eslint.rules.vocabularies.js` (third review F1); and for its own live-log run, the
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
| Default selection is the open session, else the one closed last; `--session` names one; an unknown id is `SessionUnknown`; a log with no session is `NoSessionToAccount`; each refusal through the CLI with its stream and exit. Fixtures with two closed sessions and one open. | The first session; a silent empty account. |
| A constructed session gives exactly, in order and by op: present at open, implementer, review ending on another tree (changed during review), a logged change whose `from` is the chain's tree, correction, between steps unlogged; the self-check passes; exit 0. | Each step's own start and end used; rows compared by count. |
| A review that ends on B followed by a change recorded from A (the session's current tree) to C: the walk stops at the change, "unsupported: change recorded from another tree", with the rows before it, exit nonzero; no duplicate row and no invented B-to-A gap. | The change's `from` trusted; a gap row fabricated. |
| Each unsupported case of the input domain (a retry request; a retry result; a back-up request; a back-up result, among them two back-ups to one target; an owner-ended step; a running attempt; no kept end tree; a missing object; a failed read; an undecodable read; a non-UTF-8 path; a changed gitlink) stops the walk with its own reason at its event position, keeps the rows before it, prints "not run", and exits with the incomplete status. Dogfood-25's sequence stops at its back-up. | One reason for all; a missing object as an empty diff; walking past it; exit 0. |
| A log with a corrupt event after valid ones fails the account with the log's error and no rows, distinct from a failed git read. | Rows printed from a partial log. |
| The self-check fails, printed and exit nonzero, when a link is altered so paths match but one path's content differs, and when only a mode differs. | A path-name comparison. |
| Raw read: full 40-character ids; a rename shows both paths, and a rename then an edit, and then a deletion, compose correctly; a mode-only change is a row; two empty files are not paired; two names that a lossy decoding would merge stay two, and round-trip through JSON and Markdown; a path changed and changed back shows both rows; an `excludeDigest` change is a row. | Abbreviated ids; `--no-renames`; pairing by the empty blob; a lossy text decode; net-zero history dropped. |
| Read-only: the log and `-wal`, the state directory but `-shm`, the refs and the object store are byte-identical after a run on an open session; no lock, ledger, client-home or worktree read is called; it runs while the lock is held. | Any write, object, lock, settle or forbidden read. |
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
   used; a change's recorded `from` trusted; a restore walked through;
   walking past an unsupported event; one reason for every unsupported case; a missing
   object as empty; the self-check comparing paths only, or ignoring
   modes, or always passing; abbreviated ids; `--no-renames`; the empty
   blob paired; a lossy path decode; rows from a partial log; exit 0 on
   an incomplete account; a forbidden read; a lock taken; any write.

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

The third review (`mxmfssw4-qy5nsp`, 6 major, 2 minor) showed that
restores cannot be supported soundly in this slice: every retry follows
an owner-ended step (F2), a restore's result names no request (F5), and a
change's recorded `from` can disagree with the chain (F3). The owner cut
restores and owner-ended steps from the supported set and ruled that the
session opens on this revision without a further task review. F1: the
vocabulary files and the preflight (rulings 8, 9). F2, F3, F5: the input
domain and ruling 2. F4: the whole-log failure (ruling 5). F6: byte
paths and reversible output (ruling 4). F7: objects, lock and spies
(ruling 5). F8: refusals and the output contract (ruling 7).

### Session record (mxminum8-6axpd3, 2026-12-13)

Closed `finished` with the owner's OK after the Codex re-gate, whose two
minor findings, with review 3's one, the owner overruled and carried to
dogfood-40b2.

| Step | Client | Result |
|---|---|---|
| implement (`mxmio1ef-bb5nr1`) | Claude, Opus 5.5 | Success ($28.26); 13 scratch stubs left for the coordinator |
| coordinator change (`mxmktbgh-yhzmfj`) | | deleted the stubs |
| check 1 | | green, 7034 passed |
| review 1 (`mxml0ey0-tof2hb`) | Codex, whole | 6 major, 1 minor; correction 1 ($9.73) |
| check 2 | | green, 7054 passed; live accounts of dogfood-37 to 40a correct |
| review 2 | Claude, since-last | no findings |
| gate (`mxmmlu4z-2f4wyc`) | Codex, whole | 4 major, 2 minor; correction 2 ($3.60) |
| check 3 | | green, 7060 passed |
| coordinator verification | | base run, 28 mutants, live runs of dogfood-25 and skills' semver-gate |
| review 3 (`mxmngsce-r5cvar`) | Claude, since-last | 1 minor, overruled and carried (owner's round rule) |
| re-gate (`mxmniwkq-g2b3o1`) | Codex, whole | 2 minor, overruled and carried (owner) |

Review 1's F1 was the slice's largest defect: the walk required the kept
start tree before `Intended` and the end tree before `Finished`, while
production appends them the other way round (`attempt-intent.ts:64`,
`attempt-batch-f.ts:68`); the shared fixture had reversed both pairs, so
every test passed on an order production never writes. The live-log run
of ruling 9 is what such a fixture cannot fake: on copies of the real
state, the accounts of dogfood-37, 38, 39 and 40a exit 0 with the
self-check passed, and 39's and 40a's final trees equal the trees of
their landed slice commits (38's differs by the 0.3.8 changes its 3-way
landing carried); dogfood-25 stops at "unsupported: back-up requested, at
3824" with its earlier rows, exit 3; skills' semver-gate exits 0, its
diff's patch id equal to its landing's. The real logs' checksums were
unchanged. The gate added git's lazy fetching and replacement refs,
disabled for every account read in one place.

Verifier (`~/Desktop/tarlatan-runs/dogfood-40b1/base-and-mutations.md`):
25 of 28 mutants killed at assertions. The handoff's stub list was
incomplete and 12 tests labeled new behavior pass at the base. Survivors
(op-id interleaving for review 1's F1, full ids at the decoder, a direct
filesystem read) are carried to dogfood-40b2 with the re-gate's minors.

#### The account of this session (ruling 7)

`tl account --session mxminum8-6axpd3`, run after the close, read-only
against the real log (checksum unchanged): exit 0, complete.

- Session: mxminum8-6axpd3, closed
- Base: 9c3215531c485464429b593a558d584190a1150c
- Final tree: c03a54c9b8d752b4375429c84bd4a29bcd995e01
- Self-check: passed
- Complete: yes
- Not covered: ignored and excluded files are never in a kept tree
- Not covered: anything outside the snapshots is not covered
- Not covered: a case-only rename on a case-insensitive file system may not reach the tree

Rows:

1. implementer, at 7051 (op mxmio1ef-bb5nr1): e457d850b77b454f02ccf5c9912fcc1b75c65cc3 to 65b4e447bd2dc51c0933edac3998854a8793aca6, 61 paths
2. logged change, at 7053 (op mxmktbgh-yhzmfj): 65b4e447bd2dc51c0933edac3998854a8793aca6 to 06c74bae7b11c778160bbc5a8ae0c46345984041, 13 paths
3. correction 1, at 7085 (op mxml4ci5-pp2wlt): 06c74bae7b11c778160bbc5a8ae0c46345984041 to 966111820d2355e901677bed3b1bc979e139f751, 32 paths
4. correction 2, at 7131 (op mxmmqavg-1447l3): 966111820d2355e901677bed3b1bc979e139f751 to c03a54c9b8d752b4375429c84bd4a29bcd995e01, 16 paths


The full account, per path, is committed beside this task as
`2026-12-13-dogfood-40b1-account.md`.
