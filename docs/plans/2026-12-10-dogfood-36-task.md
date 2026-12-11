# Dogfood-36: a test file passed as its package (GitHub #8)

## Task

On a Go target the implementer and the corrector cannot run a focused
test through `tl-test`. `tl-test` gives the runner exactly the files the
agent names (`src/program/test-run.ts:211`,
`Arr.appendAll(run.spec.command, run.files)`), after checking each is a
regular file in the worktree that matches one of the command's `files`
patterns (`src/runtime/test-paths.ts`). `go test` given a `_test.go`
file builds "a single synthesized package made up of exactly those
files" (`go help packages`), so a test that uses its package's code
fails to build; `./<dir>` runs the package.

After this task a test command may set `"passAs": "package"`. The agent
still names test files, every existing check runs on them unchanged, and
the runner gets each file's directory as `./<dir>` (`.` at the
worktree's root), once per directory, in first-seen order.

Read the approved design, `2026-12-10-go-package-tests-design.md`
(Approaches, Design, Provenance), and the code it touches:
`src/domain/test-runs.ts` (`TestCommandSpec`, `TestLaunch`, `TestRun`),
`src/format/test-commands.ts` and `test-command-settings.ts` (the
configuration's decoder and its per-entry refusals),
`src/format/test-command-example.ts`, `src/program/test-launch-writing.ts`
(the launch file), `src/features/test-arguments.ts` (the text checks),
`src/program/test-run.ts` and `test-run-print.ts` (the run and what it
prints), and `src/format/test-brief.ts` (the brief's test section).

Prior art: none beyond the design. The lessons note
(`docs/plans/2026-11-23-prior-art-lessons.md`) has no row on test
runners.

### Input domain

A command's `passAs` is absent, `"files"`, `"package"`, another string,
or not a string. The agent names one or several files, under one
directory or several, at the worktree's root or nested, with
duplicates, up to `maxFiles` and beyond it. Each file passes the
existing checks or fails one (pattern, plain path, link on the path, not
a regular file, outside the worktree). The launch file was written by
this build, with or without `passAs`.

Out of scope (do not build): directory or module-path arguments, any
argument template, `-run` or any flag (flags stay refused), a change to
any existing file check or its order, a change to `example`'s check.

### Rulings for this task (do not reopen)

1. **Configuration (owner, design).** `testCommands[i].passAs` is
   optional: `"files"` (the default, today's behavior) or `"package"`.
   Any other value, or a value that is not a string, refuses the
   configuration with `ConfigUndecodable`, naming `testCommands[i].passAs`
   and why, as the other entry errors do. The two tokens are outside
   tokens: Domain names the vocabulary with its own distinctive names
   (AGENTS.md, "Closed vocabularies"), and the decoder keeps the tokens
   in a constant at its top.
2. **Launch file (owner, 2026-12-10, task review F4).** `TestCommandSpec`
   carries the form as a required field, so `tl-test` reads it from the
   launch file, never the configuration. The writer always writes it, for
   `"files"` commands too, and a launch file without it is refused with
   the existing launch-decoding refusal. That is the guard behind the
   owner's patch exception (the design's "Launch file"): writer and
   reader are the same release within one launch, and a stale launch
   file is refused, never misread.
3. **The checks are unchanged.** Every refusal `tl-test` gives today it
   gives, in the same order and with the same reason, for a `"package"`
   command too. `maxFiles` counts the files the agent named, before any
   mapping.
4. **The mapping (design; provenance faithful).** One pure function in
   Features takes the checked files, in the order given, and returns the
   runner's arguments: for `"files"`, the files unchanged; for
   `"package"`, each file's directory (POSIX `dirname` of the checked
   relative path, computed with string operations, since Features may
   not import `node:path`; task review F5), written `.` when that is
   the root and `./<dir>`
   otherwise, duplicates dropped with the first occurrence kept
   (`Array.dedupe`). `test-run.ts` appends its result to the command.
   Nothing else reaches the argv.
5. **Where the argv shows (task review F8).** `tl-test` prints no argv
   and records none; it sends the argv to the holder in its request
   (`src/runtime/test-group-request.ts`). The tests observe the argv
   through that request and through a stub runner that prints its
   argv. Text that names the files the agent passed keeps the files.
5a. **A wildcard refused (owner, 2026-12-10, task review F3).** In
   package mode, after every existing check passes, a file whose
   directory contains `...` anywhere is refused with a new
   `TestRefusalReasons` member (named by the builder, its token
   `package-pattern`), naming the file, and the runner does not start.
   `go help packages`: "An import path is a pattern if it includes one
   or more \"...\" wildcards". File mode is unchanged.
6. **Brief.** For a `"package"` command, the brief's line for it says
   that `tl-test` runs the package of each named file. A `"files"`
   command's line, and the whole brief with no `"package"` command, are
   byte for byte as in 0.3.5.
7. **Documentation.** README's "Test commands": the new key, and the
   `example` sentence that recommends it for "Go's import paths" is
   corrected (a Go command sets `passAs` and names a `_test.go` file).
   `docs/how-it-works.md`, the layer READMEs and the CHANGELOG under
   "Unreleased". A patch release.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Decoding: absent and `"files"` decode to the files form; `"package"` to the package form; `"dir"`, `""`, `1` and `null`, each in the second entry, refuse `ConfigUndecodable` whose reason names `testCommands[1].passAs` and the value (not the generic excess-key message). An existing configuration with no `passAs` decodes to the same specs as 0.3.5 plus the files form. | An unknown value accepted or silently defaulted; a reason that 0.3.5's excess-key error would also give. |
| The mapping, table-driven: `["a/b/x_test.go"]` gives `["./a/b"]`; `["x_test.go"]` gives `["."]`; `["a/x_test.go", "b/y_test.go", "a/z_test.go"]` gives `["./a", "./b"]`; `["b/y_test.go", "a/x_test.go"]` keeps `./b` first; the files form returns `["b/y_test.go", "a/x_test.go", "b/y_test.go"]` unchanged. | Order sorted; duplicates kept; `a/b` without `./`; the root as `./` or `""`. |
| The checks first, through `tl-test` on the real holder with a stub runner that prints its argv and writes a start marker: a `"package"` command with a file that fails each existing check refuses with the same reason, argument and exit code as a `"files"` command, and no marker appears. Competing failures keep today's precedence: an earlier disk failure before a later text failure, and a valid file followed by an invalid sibling in the same directory. Exactly `maxFiles` files (repeated names under one directory) runs; one more refuses. The early flag and empty-input guards hold. `outside-worktree` through the existing Runtime oracle (`test/runtime/test-paths-oracle.test.ts`). A file under `app/.../` refuses with `package-pattern` in package mode and runs in file mode. | A mapped directory checked in place of the file; `maxFiles` counting directories; the wildcard passed to the runner. |
| The argv, through the same path: a `"package"` command given two files in one directory runs the command with one `./<dir>`; a `"files"` command runs with the files, as in 0.3.5. The printed and recorded argv matches what the stub runner printed. | The files passed to a `"package"` command; the printed argv differing from the run. |
| Launch file, from a production configuration with one command of each form: both the launch file and its kept copy hold each form, and the real runner's argv differs accordingly. A raw launch file without the field is refused. | A writer that omits the form; a hand-written launch fixture standing in for the writer; a missing field read as `"files"`. |
| Brief: the exact text for a mixed list (a `"package"` command with an `example`, a `"files"` command), and a byte comparison against `v0.3.5` for an all-files brief, for Claude's and Codex's implement and correct briefs, with the value carried from a production configuration through the launch. | The note on a `"files"` command; a changed all-files brief. |
| Go, end to end (coordinator, not the implementer's sandbox): on a scratch module whose test calls a function defined in a sibling source file, `tl-test` with `["go", "test"]`, the pattern `app/**/*_test.go` (a configured pattern may not start with a wildcard; task review F2), `"package"` and a writable Go build cache, given the test file, exits 0 and shows `ok` for that package; the same command in file mode fails to build. | The file passed to `go test`. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md` or `.claude/`. The lint configuration stays
   as it is, with one exception (owner, 2026-12-10, task review F11):
   register the new vocabulary's names and module in
   `eslint.rules.vocabularies.js` (`closedNames`, `canonicalModules`),
   add one line per name to `lint-fixtures/src/features/bare-names.ts`,
   and update the name count in `test/lint/fixtures.test.ts`, as
   AGENTS.md's "Closed vocabularies" requires. No rule changes.
2. Read the design and the code named above.
3. Test-first. Run `bun run docs` and `bun run check`. Keep files under
   250 lines; `src/format/test-commands.ts` (250) and
   `src/program/test-run.ts` (241) are at or near the limit, so extract
   before adding.
4. Documentation as ruling 7.
5. The coordinator: the full suite, the base run on `v0.3.5`, the Go end
   to end run, and the mutations (the mapping returning the files for
   `"package"`; sorting; keeping duplicates; dropping the `./`; the root
   as `./`; the checks run on the mapped directories; `maxFiles` counted
   after mapping; an unknown `passAs` defaulted to `"files"`; a launch file
   without the form read as `"files"`; the `...` refusal dropped; the
   `...` refusal applied in file mode; the brief note on every command), each with its killing test.

### Rules

As dogfood-32's Rules (which dogfood-33, 34 and 35 kept).

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard, with whether it needs the base stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Task review (2026-12-10)

Task review `mxi2z6gi-6m6r34` (Codex, worktree at `3c37d48`, whose
`src/` and `test/` match `v0.3.5`) found nine major and three minor
findings. The owner ruled F3, F4 and F11; the coordinator answers the
rest. These answers are rulings of this task.

- F1, dispatch: dogfood-32's ruling 5 holds. The implementer writes the
  code, tests and docs and runs only `bun run docs`, `bun run check` and
  `rg`. The coordinator supplies `node_modules`, Bun 1.4.5, Python 3,
  Node 26 or later, Go 1.26 on `PATH`, readable Git metadata and
  writable deliverables, `site/` included. It runs the full suite, the
  base run on `v0.3.5` (`f0b75bd`), the mutations, the README humanizer
  and the Go case. Real-holder fixtures use scratch paths outside
  `/private/tmp/claude-`. No live client run.
- F2: the Go row's pattern is `app/**/*_test.go`. The root-file case
  stays in the mapping table.
- F3 (owner): ruling 5a.
- F4 (owner): ruling 2 and the design's "Launch file".
- F5: ruling 4 says how `dirname` is computed.
- F6 to F10: the Tests rows for decoding, mapping, the checks, the
  launch file and the brief now hold the reviewer's cases. Ruling 5
  names where the argv shows.
- F11 (owner): Steps item 1.
- F12, defaults: `TestCommandSpec.passAs` is required. The
  configuration decoder fills the files form when the key is absent,
  and the launch writer writes it for every command. Surgical updates
  allowed, each listed in the handoff: the configuration goldens
  (`test/format/test-commands.test.ts`), the decoded launch equality
  (`test/program/test-launch-writes.test.ts`), the raw launch key lists
  on both copies, and the typed `TestCommandSpec` fixtures
  (`test/facade/tl-test-fixture.ts`, `test/format/test-brief.test.ts`,
  `test/program/test-launch-fixtures.ts`, and any other the type
  checker names), each gaining the files form and nothing else. The
  absent-configuration assertion stays.

### Session record (mxi84ewz-94ve6m, 2026-12-10 and 11)

Closed `finished --without-gate` with the owner's OK, under the Codex
economy. The steps:

| Step | Client | Result |
|---|---|---|
| implement | Claude | Success |
| coordinator change 1 (owner OK) | | six assertions missed `tl-test`'s `\| ` output prefix; `TestArgumentForms` missing from the test's vocabulary list |
| review 1 (`mxiddp9d-nf5pjh`) | Codex, whole | 2 major, 3 minor; correction 1 |
| coordinator change 2 (owner OK) | | a Codex brief assertion contradicted the denial and waiting rules, which have named `tl-test` since 0.3.5 |
| review 2 (`mxiek3vm-ae3cz1`) | Claude, since-last | no findings |
| gate 1 (`mxif0tol-t029cn`) | Codex, whole | 1 major, 1 minor; correction 2 |
| review 3 (`mxig48tc-91jxmp`) | Claude, since-last | 1 major (ruling R2); `rounds grant 1` (owner); correction 3 |
| coordinator change 3 (R2) | | golden generated, unused helper deleted |
| review 4 (`mxiyv6b8-dy10ez`) | Claude, since-last | no findings |

Review 1's findings: an integration test under the 5 s default (F1),
briefs proven for Claude's implement launch only (F2), no assertion on
the holder request (F3), the mapping evaluated before the disk checks
(F4), and the README overstating the stale-launch guard (F5). Gate 1's:
no whole-brief comparison with 0.3.5 (F1) and a partial inventory in
the handoff (F2). Correction 2 answered gate 1's F1 by rendering 0.3.5's
brief at test time with `git archive v0.3.5`, which passes in a full
clone and fails in CI's tagless depth-1 checkout (shown in such a clone).
The owner ruled (R2) that tests may not depend on git tags or history;
the comparison now reads a committed golden,
`test/fixtures/briefs/v035-all-files-briefs.json`, generated once with
the command it records, holding no machine path or op id, stable over
two further runs, and passing in a tagless depth-1 clone.

Mutations (`~/Desktop/tarlatan-runs/dogfood-36/base-and-mutations.md`,
run before correction 1): 13 run, 13 killed; the base run on `v0.3.5`
failed every new-behavior test and passed every guard, and the
hand-copied 0.3.5 brief golden matched v0.3.5's renderer. The Go case
(coordinator): `go test` through `tl-test` in package form passes on a
module whose test uses a sibling file's function; the same file in file
form fails to build (`undefined: Double`). A directory named `...`
under a `**` pattern is refused `no-pattern-match`, since `**` skips
dot directories; `package-pattern` refuses it under a pattern that
names it.

The final check on `assisted`, with the slice applied (51 files, each
identical to the supervisor worktree's, which passed the owner's check at
07:28 with 6092 tests), failed twice on timeouts: 104 tests, then 156,
in unrelated program and runtime tests, while the Mac slept mid-run and
the load average stood at 137 to 152. By the owner's ruling the slice
landed on CI's full suite instead; the tag waited for it.
