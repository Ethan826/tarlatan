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

After this task, on macOS, every append to the log and the ledger and
every file flush above reaches stable storage before tarlatan goes on;
elsewhere the behavior is today's `fsync`.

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
The lessons note (`docs/plans/2026-11-23-prior-art-lessons.md`): the
row "Record intent before the effect, append-only" holds and is
unchanged; no other row applies.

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
   goes on. When the symbol cannot be loaded it fails the call with the
   existing `StateFileFailed`-style error of its caller, never a silent
   skip. On other platforms it is `fsync`. The choice of mechanism is
   one pure function of the platform in Domain or Features, injected,
   never a flag (AGENTS.md: inject implementations).
3. **Dependency intake.** `bun:ffi` is marked experimental by Bun. The
   implementer writes its entry in `docs/dependency-intake.md` by that
   document's procedure: what it drags in (nothing outside Bun), what
   the import says, how much is used (one symbol), whose release cycle
   (Bun's, already pinned at 1.4.5), and the tripwire: a test that
   loads the symbol and checks its signature, so a Bun upgrade that
   breaks it fails a test.
4. **Ordering stays as it is.** A state file is flushed (file, rename,
   directory) before the record naming it is appended, as today; this
   task makes each step durable, and changes no order.
5. **The `Launched` append (audit suspicion).** No behavior change in
   this task. Add a characterization test: inject a failure of the
   `Launched` append after `startClient` succeeds, and assert what is
   observable today: the command's error and exit code, what the log
   holds (`Intended`, no `Launched`), what `status` shows for the
   attempt, whether `step-ended` can settle it, and whether the client's
   output reaches the raw file. Report the result in the handoff; a
   lost output is carried to the roadmap with the owner, not fixed here.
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
8. **Who runs what (as dogfood-37 ruling 8).** The implementer writes
   every test and runs only `bun run docs`, `bun run check` (its own
   git calls allowed) and `rg`. The coordinator provides `node_modules`,
   Bun 1.4.5, readable git metadata and writable deliverables and
   `site/`, and runs the full suite, the base run on `v0.3.7`, the
   mutations, the latency measurement and a Linux run of the touched
   suites (CI). No live client run.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Pragmas: a log and a ledger writer opened on a new store and on an existing store at every known version read back `synchronous` 2, `fullfsync` 1, `checkpoint_fullfsync` 1, on the connection the caller gets. | Set on a connection that is then closed; set only for a new store; set on one store only. |
| A pragma that does not take: with the read-back injected as 0 for each pragma in turn, the open is refused with the store's refusal naming that pragma and the value, no transaction runs, the file is not stamped, and the connection is closed. | A silent accept; a generic refusal without the pragma; a stamped store. |
| Mechanism choice, pure: macOS gives the full flush with fallback; every other platform gives `fsync`. | A flag; Linux calling the FFI. |
| Full flush on macOS, real: on this Mac the capability calls `fcntl` with `F_FULLFSYNC` on a real file and returns success; observed through the FFI call's return and an injected spy around the symbol, not by timing. On Linux CI the same test runs the `fsync` path and asserts it. | A test that passes whatever the platform does; a timing-based assertion. |
| Fallback: an injected `fcntl` failing with `ENOTSUP` falls back to `fsync` and the publish succeeds; a symbol that cannot be loaded fails the publish with the caller's error naming the cause; nothing is appended after a failed publish. | A swallowed load failure; fallback on a load failure. |
| Every site: publication (file and directory), the binding (both), and the launch files use the capability; `rg fsyncSync src` finds only the capability's own module. A gate test asserts that list. | A site left on `fsyncSync`. |
| Order: publishing a file then appending its record calls, in order, file flush, rename, directory flush, then the append (spied). | An append before the directory flush. |
| Tripwire: loading the `bun:ffi` symbol and its declared signature is tested, so a Bun change that breaks it fails a test. | No test that touches the real symbol. |
| The `Launched` append characterization (ruling 5). | A test that asserts a behavior it did not observe. |
| Unchanged: every existing storage, publication and binding test passes unchanged; log and ledger bytes on disk are as at `v0.3.7` for the same appends (format unchanged). | An edited expected value. |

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
   (one pragma not set; read-back not checked; pragmas set after the
   transaction; the macOS path calling `fsync`; the fallback taken on a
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
and audit") starts here, with its guards: a finding the coordinator tags
test strength, fixture or tooling (the tag and its reason recorded with
`ruling add`; product when in doubt) is settled by the coordinator's
evidence, stated as a mutant run before the fix and killed at an
assertion after it, the whole mutant list rerun, and the base run; a
correction whose diff is confined to `test/` and `docs/` and answers
only such findings gets no Claude since-last review once that evidence
is recorded; a strengthened test that fails on real code becomes a
product finding.
