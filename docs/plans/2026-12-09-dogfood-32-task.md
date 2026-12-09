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

- a test command may name `example`, one argument its own patterns
  accept; the implement and correct briefs (Claude's and Codex's) show
  it beside the command's call, and a `no-pattern-match` refusal names
  the command's patterns and the example;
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
   argument check for that command (`testFileRefusal`,
   `src/features/test-arguments.ts:116`: not a flag, a plain path, a
   match of one of the command's `files` patterns); otherwise the
   configuration is refused with `ConfigUndecodable` naming the entry
   and the reason. Absent, nothing changes. Not part of the target
   binding; the launch file (`TestLaunch`) carries it so `tl-test` can
   print it.
2. **The brief.** A command with an example gets, after its call,
   `` e.g. `<launcher> <name> <example>` ``; without one, the line is
   byte for byte v0.3.2's. The run rules (both clients) gain one rule:
   `tl-test`'s `REFUSED` result is about the arguments, not a denial:
   read its reason, fix the arguments and run again; the stop rule
   applies to the sandbox, not to it.
3. **The refusal.** For `no-pattern-match`, `tl-test` prints, before
   its result line (which stays last and unchanged), one line naming
   the command's patterns and, when there is one, the example. Other
   refusal reasons print as before.
4. **An incomplete review explained (owner: shown now, log unchanged).**
   When a review (session or task review) is recorded `Unclassified`
   and its message holds the marker, the launch prints on stderr, after
   its result (dogfood-31's `AfterResult`), one line: the reviewer's
   reason (truncated to 300 characters) and the owner's way to complete
   the review: run the checks the reviewer could not, record them with
   `tl check` or `tl check waive --note`, then retry with `tl retry`
   (session) or run `tl task review` again. `status` shows the reason
   for the open session's last review when it was such a review. No
   event records it; the outcome stays `Unclassified`. A distinct
   outcome is a v0.4 candidate.
5. **Who runs what**, base and mutations as dogfood-31 ruling 8
   (prerequisites included; the base is the commit that lands this
   task, with the least stub where the old decoder refuses `example`).
   No live run.
6. **Existing tests** (as dogfood-31 ruling 10): new cases in new
   files; surgical updates only where a brief golden gains the new run
   rule (Claude and Codex), a decoded configuration or launch file gains
   the optional field, or a fixture constructor needs a default. Each
   listed in the handoff.
7. **Effect style** (owner, 2026-12-08), as dogfood-31 ruling 11.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Decoding: no `example` decodes as before; an example matching one of the command's patterns decodes; one matching none, one starting with `-`, one not a plain path, an empty or non-string one each refuse with `ConfigUndecodable` naming the entry's index and the reason; a second command's bad example names index 1. | An example checked against another command's patterns; any string accepted. |
| Brief, Claude and Codex, implement and correct: with an example the call line gains `e.g. ...` with the launcher, name and example; without one the line equals v0.3.2's byte for byte; the new run rule appears once in each. | The example shown for the wrong command; the old line changed. |
| `tl-test`: refused `no-pattern-match` for a command with an example prints the patterns and the example on a line before the result line, and the result line is unchanged and last; without an example, the patterns only; a `leading-dash` refusal prints no such line. | The hint after the result line; a hint on every refusal. |
| An incomplete review, session (Claude and Codex) and task review, through the CLI: recorded `Unclassified` as today, stdout unchanged, and one stderr line after the result with the reason and the next steps; a 400-character reason is cut at 300; `status` shows the reason. A marker inside a fence or quote, a `ChangesRequested` or `Success` review, and an `Unclassified` review without the marker print nothing. | The line from a quoted marker; the line before stdout; the outcome changed. |
| *Guard:* every existing brief, decoding, `tl-test` and review test keeps its assertions, with ruling 6's updates only. | A regression in the default path. |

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
   (the example not checked against its own command's patterns; the
   hint after the result line; the hint on every refusal; the
   incomplete line from a quoted marker; the line before stdout), each
   with its killing test.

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
