# Dogfood-38: durable appends and state files

## Task

A power loss or kernel panic can roll back appends that tarlatan treated
as done, and can lose the bytes of files its log names. Two causes, both
observed:

- The log and the ledger open in WAL mode with SQLite's default
  `synchronous` and no `fullfsync`. `walTaken`
  (`src/runtime/sqlite-open.ts:119`) sets `busy_timeout`, kept WAL files
  and `journal_mode=WAL`; nothing in `src/` sets `PRAGMA synchronous`,
  `fullfsync` or `checkpoint_fullfsync`. The audit
  (`research/fable-audit-2026-12-11.md`, F1) read `synchronous: 1`,
  `fullfsync: 0` under Bun 1.4.5 with Apple's SQLite 3.51.0. WAL at
  NORMAL survives a killed process but not a power loss: the last
  commits can roll back.
- Every file flush goes through `node:fs`'s `fsyncSync`: state-file
  publication (`src/runtime/state-file-publish.ts:75`, `:168`), the
  target binding (`src/runtime/binding-file.ts:58`, `:100`) and the
  `tl-test` launch files (`src/runtime/test-launch-files.ts:93`). In Bun
  1.4.5 that is libc `fsync` (`oven-sh/bun` at tag `bun-v1.4.5`,
  `src/sys/lib.rs:3120`). On macOS `fsync` hands data to the drive but
  does not flush the drive's cache; only `fcntl(fd, F_FULLFSYNC)` does
  (fsync(2) and fcntl(2) man pages). So turning on SQLite's `fullfsync`
  alone would make a record durable that names a file whose bytes might
  not be.

After this task (owner, 2026-12-11, task review F3): every commit to
the log and the ledger is synced with `synchronous=FULL` on every
platform, and on macOS with `F_FULLFSYNC` (`fullfsync`), so it reaches
stable storage before tarlatan goes on. Every file flush above reaches
stable storage on macOS when `F_FULLFSYNC` succeeds; when it fails with
an errno the flush falls back to `fsync`, which is today's durability,
and tarlatan says so once on stderr. On other platforms file flushing is
today's `fsync`, unchanged; only the SQLite setting is stronger there.

Read the audit's F1 and its suspicions, the roadmap section "From the
Fable drafts and audit (owner, 2026-12-11)", and the code: the files
named above, `src/runtime/sqlite-wal.ts` (`walRefusal`, the refusal
pattern to follow), `src/runtime/sqlite-store.ts`,
`src/runtime/project-log.ts` and `src/runtime/ledger-sqlite.ts` (the two
writer stores), `src/runtime/project-lock.ts` (a SQLite file used as a
lock, not a store: out of scope), and `src/program/attempt-run.ts:120-142`
(the `Launched` append after the client starts).

Prior art: SQLite's documentation of `PRAGMA synchronous` (WAL with
FULL syncs the WAL on every commit), `PRAGMA fullfsync` and
`PRAGMA checkpoint_fullfsync` (macOS); Apple's fcntl(2) `F_FULLFSYNC`.
The lessons note (`docs/plans/2026-11-23-prior-art-lessons.md`),
"Approval, holds and recovery": the rows "Record intent before the
effect, append-only" and "An unknown outcome goes to a suspended state
only an authorized human releases" hold and are unchanged; ruling 5
observes the second on the `Launched` path without changing it.

### Input domain

The platform is macOS or not. A writer connection opens a new store or
an existing one, at each known store version. The pragmas take or do
not (a SQLite build that ignores `fullfsync` reads back 0). The
full-flush call succeeds, fails with an errno (for example `ENOTSUP` on
a file system that lacks it), or the symbol cannot be loaded. The flush
is of a regular file or of a directory.

Out of scope (do not build): the lock file's connection
(`project-lock.ts`), read-only connections, any change to the log's
format, events, tables or store version, the binding's format, and any
retry policy.

### Rulings for this task (do not reopen)

1. **SQLite (owner, 2026-12-11).** Every writer connection the log and
   the ledger open sets, in `walTaken` before step 3's transaction,
   `PRAGMA synchronous=FULL`, `PRAGMA fullfsync=ON` and
   `PRAGMA checkpoint_fullfsync=ON`, then reads each back. A value that
   did not take refuses the open with the store's existing refusal, its
   reason naming the pragma and the value read, as `walRefusal` does for
   the journal mode. On a platform where SQLite ignores `fullfsync`
   (anything but macOS reads it back as set but treats it as a no-op),
   the read-back still must show it set; a build that reads it back as
   0 is refused, never silently accepted.
2. **Files (owner, 2026-12-11).** A Runtime capability, the full flush,
   replaces every `fsyncSync` named in the Task section. On macOS it
   calls `fcntl(fd, F_FULLFSYNC)` through `bun:ffi` (libc, the constant
   named and its value cited from `<sys/fcntl.h>`). When that call
   fails with an errno, it falls back to `fsync` and the publication
   goes on, and the first fallback in a process prints one stderr line
   naming the path and the errno (task review F3). When the symbol
   cannot be loaded it fails the call with the existing
   `StateFileFailed`-style error of its caller, never a silent skip, and
   never a fallback. When the fallback `fsync` itself fails, the call
   fails as today's `fsyncSync` does. On other platforms it is `fsync`
   and the native loader is never called. The platform is read through
   Runtime (a direct `process.platform` read in Program trips
   `test/runtime/git-process-gate.test.ts:34`); the choice of mechanism
   is one pure function of that platform in Domain or Features, and
   Program injects the implementation (AGENTS.md: inject
   implementations; Features may not import Runtime,
   `eslint.rules.layers.js:13`). `bun:ffi` and any `node:os` call need
   narrow ambient declarations beside the existing ones
   (`tsconfig.json:7`, `src/runtime/node-fs-io.d.ts`). Keep
   `DirectoryCalls` compatible with the tests of descriptor cleanup and
   error precedence (`test/runtime/state-files-failures.test.ts:30`).
   The native facts, supplied (task review F1): `F_FULLFSYNC` is 51
   (`MacOSX.sdk/usr/include/sys/fcntl.h:259`, "fsync + ask the drive to
   flush to the media"); the prototype is
   `int fcntl(int, int, ...)` (`:605`). The call passes no variadic
   argument, so binding it as two `i32` arguments returning `i32` is
   the fixed-argument part of the Apple arm64 ABI, which passes the two
   fixed arguments in registers; a third (variadic) argument would go
   on the stack and must never be added.
3. **Dependency intake.** `bun:ffi` is marked experimental by Bun. The
   implementer writes its entry in `docs/dependency-intake.md` by that
   document's procedure: what it drags in (nothing outside Bun), what
   the import says, how much is used (one symbol), whose release cycle
   (Bun's, already pinned at 1.4.5), and the tripwire: a test that
   loads the symbol and checks its signature, so a Bun upgrade that
   breaks it fails a test.
4. **Ordering stays as it is.** A state file is flushed (file, rename,
   directory) before the record naming it is appended, as today; this
   task makes each step as durable as ruling 2 allows, and changes no
   order. A failed publication never appends the record that would
   name the failed file; other records keep today's behavior, for
   example `tl check` recording the command without its output and
   appending `CheckEnded` before surfacing the publication error
   (`src/program/check-entry.ts:153`, `src/program/check.ts:83`; task
   review F7).
5. **The `Launched` append (audit suspicion).** No behavior change in
   this task. The implementer writes a characterization test; the
   coordinator runs it and records what it observed (task review F2).
   The test uses a synthetic child through the real starter
   (`startClientWith`), not the fake client, whose output is written
   before it returns (`test/fixtures/clients/fake-client.ts:115`). The
   child writes some output, then waits for a release the test sends
   after the injected `Launched` append failure, writes more and exits.
   Assert separately the bytes in the streaming file
   (`src/program/attempt-client-launch.ts:21`) and whether the published
   raw path exists; the facade's error and exit code
   (`src/facade/cli-print.ts:64`); the log (`Intended`, no `Launched`);
   what `status` shows for the attempt; and that `step-ended` appends
   `StepEndedByOwner` (an attestation: it publishes no output and does
   not settle the ledger itself, `src/program/session.ts:70`; task
   review F9). The existing `Launched` failure tests
   (`test/program/review-tmpdir-points.test.ts:80`) stay as they are. A
   lost output is carried to the roadmap with the owner, not fixed
   here.
6. **Cost.** The coordinator measures append latency (100 appends to a
   scratch log, p50 and p95) and a state-file publish (100 publishes of
   a 64 KiB file) on this Mac, at the base and after the slice, and
   records both. Owner's threshold for the task review: p95 append at
   most 100 ms and p95 publish at most 100 ms; above that, the owner
   decides before close.
7. **Documentation.** `src/runtime/README.md` states the durability rule
   (what is flushed, how, on which platform, and the fallback), and
   `docs/how-it-works.md` where it describes the log and state files;
   CHANGELOG under "Unreleased". A patch release: no on-disk format, CLI
   or configuration change.
8. **Who runs what (as dogfood-37 ruling 8; task review F1, F2).** The
   implementer writes every test and runs only `bun run docs`,
   `bun run check` (its own git calls, `git ls-files` among them, and
   `python3` for the prose gate, are allowed) and `rg`. The coordinator
   provides, and checks before dispatch, `node_modules`, Bun 1.4.5 and
   `python3` on `PATH`, readable git metadata of the linked worktree,
   and writable `src/`, `test/`, `docs/`, `CHANGELOG.md` and `site/`;
   ruling 2 supplies the native facts. The coordinator runs the full
   suite, the base run on `v0.3.7`, the mutations, the latency
   measurement (on this Mac's APFS state directory, recording that the
   full-flush path was taken), the `Launched` characterization (ruling
   5), and the touched suites in a local Linux container (Docker, owner
   2026-12-11: no remote action before landing). No live client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Pragmas (task review F5): a log and a ledger writer opened on a new store and on existing stores at version 0, log versions 1 to 5 and ledger version 1 (`src/domain/store-version.ts:109`) read back `synchronous` 2, `fullfsync` 1, `checkpoint_fullfsync` 1 on the connection the caller gets. A traced connection shows each set and read back before `BEGIN IMMEDIATE`. The fixture starts each connection with non-default values (`synchronous` 0, `fullfsync` 0, `checkpoint_fullfsync` 0) so an omitted setter fails. | Set after the initialization commit; set on a connection then closed; set only for a new store; one store only; `checkpoint_fullfsync` never set (the audited default was already 1). |
| A pragma that does not take: the read-back injected as 0, as `synchronous` 1 (NORMAL), and as no row, for each pragma in turn, refuses the open with the store's refusal naming the pragma and the value read; asserted directly: no `BEGIN` ran, the file is not stamped, and the connection is closed. | A check that accepts any nonzero `synchronous`; a writer that begins and rolls back a transaction; a correct error with a leaked connection. |
| Mechanism choice, pure: macOS gives the full flush with fallback; every other platform gives `fsync`. | A flag; Linux calling the FFI. |
| Full flush, real, through the production wiring (task review F6): on macOS the production binding (not a copied declaration) returns 0 for `fcntl(fd, 51)` on a real APFS file, the spy shows that descriptor and command, and the fallback is called zero times. On Linux (ruling 8's container) the same test shows `fsync` on that descriptor and zero native loader calls. The test names the ABI it covers (ruling 2). | A test that passes whatever the platform does; a timing assertion; a copied signature. |
| Fallback (task review F7): an injected `fcntl` failing with `ENOTSUP` calls `fsync` on the same descriptor, the publish succeeds, and one stderr line names the path and errno (and only one for a second fallback); a failing fallback `fsync` fails the publish as `fsyncSync` did; a symbol that cannot be loaded fails the publish with the caller's error naming the cause and calls no fallback; in each failure the record that would name the file is not appended. | A swallowed load failure; fallback on a load failure; a stderr line per call; the naming record appended. |
| Every site (task review F8): spies on the real callers show the capability used for publication's file and directory flushes, both binding flushes (`src/runtime/binding-file.ts:47`, its hard-link publication), and the launcher's write (`src/runtime/test-launch-files.ts:80`); a source scan of call expressions (not declarations, so `src/runtime/node-fs-io.d.ts:142` is excluded) finds `fsyncSync` called only in the capability's module. | A site left on `fsyncSync`; a site that drops its flush entirely. |
| Order, through a real record-producing entry point (task review F8): an attempt's handoff publication (`src/program/attempt-run.ts:149`) shows file flush, rename, directory flush, then the append naming it, in that order. | A test that calls publish then append itself; an append before the directory flush. |
| Tripwire: the production `bun:ffi` binding is loaded and called in the real-flush test above, so a Bun change that breaks the symbol or its declaration fails a test. | No test that touches the real symbol. |
| The `Launched` append characterization (ruling 5). | A test that asserts a behavior it did not observe. |
| Unchanged (task review F10): every existing storage, publication and binding test passes unchanged. The coordinator writes deterministic events and ledger rows with this build and with `v0.3.7` and compares the schema (`sqlite_master`), `user_version` and the ordered stored payloads (not WAL or page bytes), and reopens this build's stores with `v0.3.7` and reads them back. | A changed schema, version or payload; a store `v0.3.7` cannot read. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, `.claude/` or the lint configuration.
2. Read the audit, the roadmap section and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep files under
   250 lines; `src/runtime/state-file-publish.ts` (196) and
   `sqlite-open.ts` (178) have room, but put the capability in its own
   module.
4. Dependency intake (ruling 3) and documentation (ruling 7).
5. The coordinator (ruling 8): the full suite, the base run on `v0.3.7`
   (`1e2bd4d`), the latency measurement (ruling 6), and the mutations
   (one pragma not set, `checkpoint_fullfsync` included; read-back not
   checked; `synchronous` accepted at any nonzero value; pragmas set
   after the transaction; a refused open leaking its connection; a
   stderr line on every fallback; the macOS path calling `fsync`; the fallback taken on a
   load failure; the fallback not taken on `ENOTSUP`; one site left on
   `fsyncSync`; the directory flush skipped), each with its killing test
   at an assertion.

### Rules

As dogfood-31's Rules: no deleted or loosened assertion; TSDoc on every
export; no casts or lint-disable comments; no change to lint
configuration, check scripts, `package.json`, `bun.lock` or CI; no
commits, no `git` but `status` and `diff`; no `claude`, `codex` or `tl`;
Bash runs only `bun run docs`, `bun run check` and `rg`.

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard, with whether it needs a base stub, and the stubs
  listed for the coordinator.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why, and the `Launched` characterization's result.

### Practice for this session (owner, 2026-12-11)

The three-session convergence practice (roadmap, "From the Fable drafts
and audit") starts here, with its guards (task review F4): a finding the
coordinator tags test strength, fixture or tooling (the tag and its
reason recorded with `ruling add`; product when in doubt; a coverage
finding with no stated wrong implementation is product) owes no gate
and is settled by the coordinator's evidence: the check green, the
finding stated as a mutant run before the fix and killed at an
assertion after it, the whole mutant list rerun, and the base run
(guards pass, new tests fail at a named assertion, no suite collects
zero tests); a
correction whose diff is confined to `test/` and `docs/` and answers
only such findings gets no Claude since-last review once that evidence
is recorded; a strengthened test that fails on real code becomes a
product finding.

### Task review (2026-12-11)

Task review `mxjt9zwj-j1x7us` (Codex, worktree at `55c4382`) found nine
major and two minor findings. The owner ruled F3 (the fallback stays and
is stated, with one stderr line) and F2's Linux route (a local
container, no remote action before landing); the coordinator answers
the rest. These answers are rulings of this task.

- F1: ruling 8's preflight and `python3`; ruling 2 supplies
  `F_FULLFSYNC` (51), the prototype and the ABI note from the macOS SDK.
- F2: ruling 5 and ruling 8 give the characterization run, the APFS
  measurement and the Linux run to the coordinator.
- F3 (owner): the Task section's guarantee and ruling 2's stderr line.
- F4: the practice paragraph's guards and the second lessons row.
- F5 to F10: the Tests rows now hold the reviewer's cases; ruling 4
  narrows "nothing appended" to the naming record.
- F11: ruling 2 names the process and layer gates, the ambient
  declarations and the `DirectoryCalls` tests.

### Session record (mxjtndol-5l90pi, 2026-12-11 to 2026-12-12)

Closed `finished` with the owner's OK after the third Codex gate, whose
two minor findings the owner overruled: F1 is fixed in the 0.3.9
release commit, F2 is carried.

| Step | Client | Result |
|---|---|---|
| implement | Claude (`claude-fable-5-2`, the account's default then) | Success ($13.57); tests unrun by ruling |
| check 1 | | 2 failed: the characterization fixture lacked a waiver (`QuotaHeld`); a session-line timeout under load, passing alone (R1) |
| review 1 (`mxjvnw55-k2rhra`) | Codex, whole | 4 major, 2 minor; owner amended ruling 3 to two symbols (R2); correction 1 ($1.67, Opus) |
| check 2 | | green, 6836 passed |
| review 2 | Claude, since-last | no findings |
| gate 1 (`mxjwh3kh-ye3ger`) | Codex, whole | 3 minor (two product, one test strength, R4); correction 2 ($1.71) |
| check 3 | | green, 6837 passed |
| review 3 | Claude, since-last | no findings |
| coordinator verification | | base run, mutations, latency, compatibility, Linux (R6) |
| gate 2 (`mxjyz4io-rtrfvn`) | Codex, whole | 1 major (docs), 3 minor (test strength); owner granted 1 round (R7); correction 3 ($1.33) |
| check 4 | | green, 6837 passed |
| review 4 | Claude, since-last | no findings |
| gate 3 (`mxknfzuh-6lye4p`) | Codex, whole | 2 minor, overruled (owner, R10 and R11) |

Review 1's cause tags (R2): F1 test fixture, F2 product (the fallback's
warning ordered after `fsync`), F3 settled by the owner's two-symbol
ruling, F4 and F5 test strength, F6 docs. Gate 1's: the fallback
notice's wording and its unescaped path (product), and a stderr test
that read its own spy (test strength). Gate 2's major: the docs said
Apple's SQLite issues `F_FULLFSYNC` on every commit, which nothing
verified; the docs now state only the pragmas set and read back, and
call the per-commit primitive an open question. Its minors and the
verifier's gaps (three `Effect.flip` cases, a made-up descriptor that
threw EBADF) were fixed in correction 3.

Base run on `v0.3.7` with the stubs of the implementer's handoff: every
guard passed and every new test failed at a named assertion, apart from
the gaps above. Mutations: all eighteen killed at an assertion.
Latency on APFS: append p95 1.13 ms (0.23 ms at `v0.3.7`), publish p95
7.93 ms (0.43 ms), under the 100 ms threshold. Stores written by the
slice and by `v0.3.7` dump identically and each reads the other's.
Linux (`oven/bun:1.4.5`, arm64): the flush takes `fsync` with no loader
call; three `test-launcher` failures need a newer Node than the
container's and fail the same way on `v0.3.7`. Report:
`~/Desktop/tarlatan-runs/dogfood-38/base-and-mutations.md`.

The implementer ran on the account's default, Claude Fable 5.2, with no
one choosing it, and corrections 1 and 2 on the default once it was
Opus 5.5 again; that led to the 0.3.8 hotfix. Correction 3 ran under
0.3.8's pin (R5).
