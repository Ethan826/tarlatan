# Dogfood-32: a valid test argument in the brief, and an incomplete review explained

## Task

Two reports from the owner's work machine (v0.3.0, a Go repository).

GitHub #8. A `testCommands` entry's `files` pattern matched Go import
paths. The implement brief listed the command as "files matching
`<pattern>` ... Call: `tl-test <name> <file>...`" (`commandLine`,
`src/format/test-brief.ts`) with no example. The agent passed a
repository path (`app/services/identity/ssn/ssn_test.go`); `tl-test`
correctly refused it (`REFUSED: no-pattern-match`,
`refusedVerdict`, `src/features/test-outcome.ts:79`); the brief's stop
rule ("When a write or command is refused and its effect is what you
need, quote the refusal ... and stop", `src/format/denials.ts`) then
stopped the agent's verification.

GitHub #7, its reporting half. The Codex reviewer could not run
`go test` or `golangci-lint` in its read-only sandbox (their caches),
ended its message with `Review incomplete: <reason>`, and the review was
recorded `Unclassified` (dogfood-26 ruling 11; `incompleteReason`,
`src/format/review-incomplete.ts:57`). The reason appears nowhere the
owner looks, and nothing says how to complete the review. The other
half of #7 (a reviewer able to verify checks) waits for #5's diagnosis.

After this task:

- a test command may name `example`, one argument that passes the
  command's own argument check; the implement and correct briefs
  (Claude's and Codex's) show it beside the command's call, and a
  `no-pattern-match` refusal names the command's patterns (the launch
  file is unchanged, so not the example);
- the briefs say that a `tl-test` `REFUSED` result is about the
  arguments, not a denial: fix the arguments and run again;
- a review recorded `Unclassified` because of the incomplete marker
  prints, after its result, the reviewer's reason and how the owner can
  complete the review; `status` shows the same for the open session's
  last such review.

Read the agent-run-tests design (`2026-11-30-agent-run-tests-design.md`,
"Briefs and the handoff", D1 to D3), dogfood-26's ruling 11 (the marker)
and dogfood-31's ruling 6 and its code (`src/program/after-result.ts`:
the line printed after a launch's result).

Prior art: none beyond the design; the configuration follows its own
strict decoding.

### Input domain

Test commands with no `example`, an `example` that matches one of the
command's patterns, one that matches none, one that `tl-test` would
refuse for another reason (a leading `-`, not a plain path), an empty
or non-string one; one command or several. A `tl-test` call refused
`no-pattern-match` for a command with and without an example; refused
for another reason. Reviews (Claude and Codex, session and task review)
whose message holds the marker, holds it inside a fence or quote (not
the marker), or does not; that end otherwise `Unclassified`, `Success`
or `ChangesRequested`.

Out of scope (do not build): translating repository paths into a
command's form; deriving an example from a pattern; a writable cache for
the reviewer (#7's other half); a new outcome for an incomplete review
(a format change, v0.4 candidate); #5.

### Rulings for this task (do not reopen)

1. **`example` (owner, 2026-12-09).** A `testCommands` entry may hold
   `example`, a string. At decoding it must pass `tl-test`'s own
   argument check for that command (the rule of `testFileRefusal`,
   `src/features/test-arguments.ts:116`: not a flag, a plain path, a
   match of one of the command's `files` patterns); otherwise the
   configuration is refused with `ConfigUndecodable` naming
   `testCommands[i].example` and the reason. Format may not import
   Features (the layer gate): the pure rule moves to Domain, or is
   shared through another permitted boundary, with `testFileRefusal`
   keeping its behavior. Absent, nothing changes and the decoded
   command has no `example` key. Not part of the target binding. **What
   it proves (task review F4):** that `tl-test` will accept the
   argument's text; not that the file exists, is a regular file under
   the worktree, or selects any test (`tl-test` checks the file on disk
   after matching, `src/program/test-run.ts:110`, and the runner
   decides what runs). The docs say so.
2. **The brief.** A command with an example gets, after its call,
   `` e.g. `<launcher> <name> <example>` ``; without one, the line is
   byte for byte v0.3.2's. The run rules (both clients) gain one rule:
   `tl-test`'s `REFUSED` result is about the arguments, not a denial:
   read its reason, fix the arguments and run again; the stop rule
   applies to the sandbox, not to it.
3. **The refusal (owner, 2026-12-09: the launch file unchanged).** The
   launch file (`TestLaunch`, both its fixed and its kept copy) does not
   change: a state-file change would need a minor release (AGENTS.md,
   "Releases"). For `no-pattern-match`, `tl-test` prints, before its
   result line (which stays last, unchanged, exit 4), one line naming
   the selected command's patterns, within the runner's existing print
   deadline and interruption handling
   (`src/program/test-run-print.ts:24`). Other refusal reasons print as
   before.
4. **An incomplete review explained (owner, 2026-12-09: shown now, the
   log unchanged).** The notice is printed when, and only when, the
   review is recorded `Unclassified` because of the marker: the client
   otherwise ran cleanly (the classification would have been `Success`
   or `ChangesRequested` but for the marker; dogfood-26's precedence
   stands, so a crash, a signal, a usage limit, a refused model or a
   malformed stream decides first and gets no incomplete notice). The
   launch prints on stderr, after its result (dogfood-31's
   `AfterResult`), one line: the reviewer's reason (its first 300
   characters) and the recovery. For a session review:
   `tl back-up <reviewOpId> --note <reason> --attest` (it restores the
   state before the review and refunds the round unless `--keep-count`),
   then run the checks the reviewer could not and record them with
   `tl check` or `tl check waive --note <reason>`, then
   `tl review --waive --attest`. For a task review: run the checks and
   rerun `tl task review <task> --include <file>` with a file holding
   their results. No admission rule changes. `status` shows the reason
   and the recovery for the open session's latest review on the current
   line when that review is such a review, read from its recorded
   handoff when the handoff's digest still matches; otherwise (a later
   review, a withdrawn attempt, no open session, a missing or changed
   handoff) it shows none. No event records it; the outcome stays
   `Unclassified`. A distinct outcome is a v0.4 candidate (roadmap).
5. **Who runs what** (as dogfood-31 ruling 8). The implementer writes
   every test and runs only `bun run docs`, `bun run check` (its own git
   calls allowed) and `rg`. The coordinator provides, and checks before
   dispatch, `node_modules`, Bun 1.4.5, `python3`, Node 26 or later on
   `PATH` and usable temporary directories (the `tl-test` harness runs
   the real holder; in Claude's scratch area its runs end `DID NOT
   START`, `test/facade/tl-test-harness.ts`), readable git metadata, and
   writable `src/`, `test/`, `docs/`, `README.md`, `CHANGELOG.md` and
   `site/`; runs the humanizer on README prose before the first review;
   and runs the full suite, the base run and the mutations. **Base
   (task review F2):** e923928, the landed v0.3.2, with its existing
   goldens; the handoff names, per new file, the expected result there
   and any least stub (the old decoder refuses `example` as an unknown
   key, so the invalid-example cases assert the field's own reason,
   which the old decoder cannot give). No live run.
6. **Existing tests** (as dogfood-31 ruling 10; task review F9). New
   cases in new files. Allowed surgical updates, each listed with its
   line: the Codex test-commands paragraph golden gaining the new run
   rule (`test/format/codex-brief-texts.test.ts:81`); Claude's
   fragment assertions stay as they are
   (`test/format/test-brief.test.ts:60`); the decoded-command and
   kept-launch goldens keep their shape, since `example` is absent when
   not configured and never in the launch file
   (`test/format/test-commands.test.ts:19`,
   `test/program/test-launch-writes.test.ts:126`); fixture defaults as
   needed. Files near 250 lines (`status-reads.ts` 247,
   `task-review-record.ts` 241) may have small extractions; new exports
   are TSDoc'd and TypeDoc-clean.
7. **Effect style** (owner, 2026-12-08), as dogfood-31 ruling 11.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Decoding: no `example` decodes as before (no key); an example matching the command's second pattern decodes; one matching none, one starting with `-`, one not a plain path, an empty or non-string one each refuse with `ConfigUndecodable` naming `testCommands[i].example` and the reason; command 1's example that matches only command 0's patterns is refused with index 1. An example-only configuration change leaves the target binding's bytes unchanged. | An example checked against another command's patterns, or against the first pattern only; any string accepted. |
| Brief, Claude and Codex, implement and correct (four combinations): with an example the full call line equals the expected line with `e.g. ...`; without one it equals v0.3.2's byte for byte; the new run rule appears exactly once in each. Through the production path, from the configuration: the captured brief shows the example, and both launch files (fixed and kept) equal v0.3.2's shape. | The example shown for the wrong command; the old line changed; the example written into a launch file. |
| `tl-test` through its CLI: `no-pattern-match` prints exactly one line, before the result line, naming every pattern of the selected command; the result line is unchanged and last; exit 4. A `not-plain-path` refusal (also after the command is loaded) and an `extra-flag` refusal (before it) print no such line. | The hint after the result line; a hint on every refusal; another command's patterns. |
| An incomplete review: recognition, outcome and the notice tested apart. Through the CLI, for a session review (Claude and Codex) and a task review: recorded `Unclassified` as today, the existing no-findings and no-draft assertions kept, stdout unchanged, and exactly one stderr line after the result (one ordered stdout and stderr record) holding the first 300 characters of a 400-character, non-uniform reason and the recovery for that review kind. A marker inside a fence and one inside a quote, each in an otherwise `Unclassified` review (a malformed stream), print nothing; a crash or usage limit with the marker prints nothing; `ChangesRequested` and `Success` print nothing. `status`, in a fresh invocation from the log and handoff: shows the reason for the latest review when it is such a review; shows none after a later review, with no open session, and when the handoff is missing or its digest differs. | The line from a quoted or fenced marker; the notice for a marker that is not why the review is `Unclassified`; the line before stdout; `status` showing a superseded or tampered reason. |
| *Guard:* every existing brief, decoding, `tl-test` and review test keeps its assertions, with ruling 6's updates only; checked at the base and by an audit of the golden diff. | A regression in the default path. |

### Steps

1. Read `AGENTS.md`; load the vendored skills it names. Do not edit
   `AGENTS.md`, `CLAUDE.md`, the lint configuration or `.claude/`.
2. Read the design sections and code named above.
3. Test-first (rulings 5, 6). Run `bun run docs` and `bun run check`.
   Keep files under 250 lines.
4. Documentation: `README.md` (testCommands' `example`), `docs/how-it-works.md`
   (the brief, the refusal, the incomplete review), the layer READMEs,
   the CHANGELOG under "Unreleased".
5. The coordinator: the full suite, the base run, and the mutations
   (the example not checked against its own command's patterns, or
   against the first pattern only; the example dropped between the
   configuration and the brief; the hint after the result line; the
   hint on every refusal after the command loads; the incomplete line
   from a quoted or fenced marker; the notice when another failure
   decided the outcome; the line before stdout; `status` ignoring the
   handoff's digest), each with its killing test.

### Rules

As dogfood-31's Rules.

### Done when

- Every fact has its test, written before its code, labeled new behavior
  or regression guard, with whether it needs the base stub.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed and every existing test changed,
  with its line and why.

### Owner answers (2026-12-09)

The example comes from the configuration (`example`), checked against
the command's own patterns; an incomplete review's reason and next
steps are shown now with the log unchanged, a distinct outcome in v0.4.
#5's code waits for the work machine's data. The cause tags follow this
slice in the next patch.

### Task review (2026-12-09)

Run `task-review.mxg43n2g-3xqqcy` (`2026-12-09-dogfood-32-task-review.md`):
ten findings. The owner ruled F3 (the recovery: back-up, check, review
for a session review; a rerun with `--include` for a task review; no
admission change; checked in the source) and F10 (the launch file
unchanged; the refusal shows the patterns only). The coordinator
answered F1, F2 (ruling 5), F4 (ruling 1), F5 (ruling 4), F6 to F8
(the tests table and step 5) and F9 (rulings 1 and 6).
