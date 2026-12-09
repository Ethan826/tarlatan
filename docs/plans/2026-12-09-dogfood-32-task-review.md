**Revise Dogfood-32 before dispatch.** The main blocker is the recovery notice. It directs the owner to commands that refuse in the state left by an incomplete review.

I reviewed clean revision `5c3b3f72900c1bfc69f54b38d94336432a72de8d` and changed nothing. Git returned the requested results after reporting that `xcrun` could not create its temporary cache. The findings below come from source inspection.

## 1. Sandbox and inputs

- **F1. The inputs are in-tree, and the coordinator must supply the execution environment.** The implementer can write the change and fixture-based tests in a writable checkout, with the dependencies, Bun 1.4.5, Python 3, readable Git metadata, and writable `site/` inherited from dogfood-31. The coordinator owns the suite, base and mutation runs, and the README humanizer pass. Add real Node 26 or later and usable temporary directories to the coordinator’s prerequisites. The `tl-test` harness explicitly says its runs return `DID NOT START` from Claude’s scratch area. The work machine’s Go repository and a live client launch are unnecessary for this slice. [Dogfood-31 ruling 8](docs/plans/2026-12-09-dogfood-31-task.md#L129) · [Node harness](test/facade/tl-test-harness.ts#L1) · [Dogfood-32 scope](docs/plans/2026-12-09-dogfood-32-task.md#L59)
- **F2. Pin the pre-change base.** Ruling 5 says to use the commit that lands *this* task, although the new assertions are supposed to fail there. Use the landed dogfood-31 baseline, retain its existing goldens, and name the expected result and any minimal stub per new test file. For invalid examples, assert the specific field reason so the old decoder’s unknown-key rejection cannot pass for the intended validation. [Dogfood-32 ruling 5](docs/plans/2026-12-09-dogfood-32-task.md#L96) · [Earlier base procedure](docs/plans/2026-12-08-dogfood-30-task.md#L101) · [Strict entry decoder](src/format/test-commands.ts#L105)

## 2. Fidelity to the cited documents

- **F3. The prescribed recovery sequence cannot complete either review as written.** An incomplete session review leaves an unusable `AwaitingHandoff`. Both check commands require a usable attempt, and `tl retry` requires an `Interrupted` session with an owner-ended attempt. Task review normally precedes session open and its brief has no recorded-check section. Even in a session where a check is admissible, task review has no path to consume that check record. Specify an executable recovery sequence for each review kind. [Incomplete session state](test/program/review-incomplete.test.ts#L37) · [Check admission](src/features/command-rules-check.ts#L41) · [Retry admission](src/features/command-rules-restore.ts#L183) · [Task-review lifecycle](src/domain/task-review-events.ts#L1) · [Task-review brief](src/format/task-review-brief.ts#L138)
- **F4. Define what an example proves.** Ruling 1 specifies the textual check, which is implementable. The title and Go report can imply that the displayed call will run. After matching, `tl-test` still requires a regular file under the worktree and rejects symlinks. A Go import path can match and still fail there. Spell out this distinction in the task and docs. The design preserves those filesystem checks, leaves test selection to the runner, and fixes the launch-file path. [Dogfood-32 ruling 1](docs/plans/2026-12-09-dogfood-32-task.md#L66) · [Design D1–D3](docs/plans/2026-11-30-agent-run-tests-design.md#L168) · [Runner’s second check](src/program/test-run.ts#L110)
- **F5. Define the review selection and precedence.** “Last such review” can mean the last incomplete review anywhere in the session or the latest review when it was incomplete. The existing `lastReview` selects only *usable* reviews, so it cannot supply the new field. Specify how to handle later reviews, withdrawn attempts, and missing or changed handoffs. Dogfood-26 also preserves earlier client outcomes. A malformed stream can independently produce `Unclassified`, and dogfood-31 can already queue a model-refusal notice. Clarify whether a genuine marker alongside such a failure warrants an incomplete-review notice. The ordered `AfterResult` mechanism itself fits the task. [Task wording](docs/plans/2026-12-09-dogfood-32-task.md#L34) · [Usable-review selector](src/features/session-line-reviewed.ts#L46) · [Recorded file integrity](src/program/recorded-files.ts#L52) · [Outcome precedence](src/features/step-outcome.ts#L131) · [AfterResult](src/program/after-result.ts#L40)

## 3. Tests and counterexamples

- **F6. Decoding and briefs need a test across the launch boundary.** The wrong-command counterexample works if command 1’s invalid example matches **only** command 0’s patterns. The valid case should match a non-first pattern to catch first-pattern-only validation. The brief counterexamples catch misassociation and old-line drift. Compare the full command lines and count the new rule in all four client/role combinations. Add a production-path test that starts with configuration, captures the actual brief, and reads both the fixed and kept launch files. A hand-built launch fixture can pass while `specOf` silently drops `example`. Also compare target-binding bytes across an example-only change. [Test table](docs/plans/2026-12-09-dogfood-32-task.md#L109) · [Launch writer](src/program/test-launch-writing.ts#L36) · [Field projection](src/program/test-launch-writing.ts#L96) · [Binding requirement](docs/plans/2026-12-09-dogfood-32-task.md#L66)
- **F7. The refusal row names a reason the CLI cannot emit for that input.** The entry parser returns `extra-flag` before reading the launch. Keep `leading-dash` for the configuration validator. Use an actual CLI `extra-flag` case and a named-command refusal such as `not-plain-path`. The latter kills a mutation that adds the hint to every refusal *after* loading the command. Assert one stdout hint, all patterns from the selected command, the example only when configured, and the exact final verdict and exit code 4. Keep the hint within the runner’s existing print deadline and interruption handling. [Entry check](src/features/test-arguments.ts#L47) · [Existing flag test](test/facade/tl-test-refusals.test.ts#L104) · [Print contract](src/program/test-run-print.ts#L24)
- **F8. Isolate marker recognition, outcome, and status.** A quoted marker in an otherwise passing review can let a broken notice parser pass because the outcome filter suppresses the line. Use quoted and fenced markers in otherwise `Unclassified` reviews to kill that mutation, and use shared stdout/stderr ordering to kill the early-notice mutation. Test status in a fresh invocation from the recorded log and handoff, including no open session, a later review, and an altered or missing handoff. Assert the exact 300-character prefix of a nonuniform reason and the agreed recovery text for each review kind. Preserve the existing no-findings and no-draft assertions. [Existing precedence and parser path](src/program/review-findings.ts#L76) · [Ordered CLI harness](test/program/model-refused-cli.test.ts#L48) · [Existing incomplete-review guards](test/program/review-incomplete.test.ts#L37) · [Recorded handoff path and digest](src/program/attempt-batch-f.ts#L78)

## 4. Existing tests and gates

- **F9. Name the affected assertions and the import gate.** The Codex paragraph golden will need the permitted insertion. Claude’s existing test checks required fragments and can retain its assertions. The decoded-command and kept-launch goldens expect the old object shape, so keep the key absent when omitted. The guard row’s generic “a regression” is best enforced by running those assertions unchanged and auditing the permitted golden diff. A direct import of `testFileRefusal` into Format fails the layer gate. Share the pure rule through Domain or use a permitted composition boundary. Several modules have little room for additions, including `status-reads.ts` at 247 lines and `task-review-record.ts` at 241. The warning-free docs build and TSDoc gate also apply. [Codex golden](test/format/codex-brief-texts.test.ts#L81) · [Claude fragment assertions](test/format/test-brief.test.ts#L60) · [Config golden](test/format/test-commands.test.ts#L19) · [Kept launch golden](test/program/test-launch-writes.test.ts#L126) · [Layer gate](eslint.rules.layers.js#L13) · [Size and docs gates](AGENTS.md#L34) · [TSDoc gate](test/docs/tsdoc.test.ts)

## 5. Owner decisions

- **Resolve F3 before dispatch.** The owner needs to approve the actual recovery instructions. A session notice can guide the owner through an eligible back-up before recording checks and relaunching the review. A pre-session task review needs a way to receive the owner’s check evidence, such as an explicit `--include` file on the rerun. Expanding check or retry admission would change behavior beyond the reporting slice. [Restore rules](src/features/command-rules-matrix.ts#L171) · [Task-review include syntax](README.md#L47)
- **F10. Confirm the launch-file compatibility ruling.** The roadmap schedules this work as a patch, and ruling 1 adds a field to both the fixed launch file and its kept copy. The repository’s release instructions require a minor for state-file changes. Confirm whether these launch artifacts are outside that rule and require the old launch shape to keep decoding. The owner’s existing decisions on the log, binding, and outcome can stand. [Patch roadmap](docs/plans/2026-11-24-robustness-roadmap.md#L948) · [Release instructions](AGENTS.md#L58) · [Both launch files](src/program/test-launch-writing.ts#L31)

```json
[
  {
    "id": "F1",
    "severity": "minor",
    "file": "docs/plans/2026-12-09-dogfood-32-task.md",
    "summary": "Make real Node 26 or later and usable temporary directories explicit coordinator prerequisites for the fixture-based suite."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-32-task.md",
    "summary": "Use the pre-change dogfood-31 commit as the base and identify the expected assertion and any minimal stub per test file."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-32-task.md",
    "summary": "Replace the prescribed recovery sequence with owner-approved steps that are admissible after an incomplete session review and can convey check evidence to a pre-session task review."
  },
  {
    "id": "F4",
    "severity": "minor",
    "file": "docs/plans/2026-12-09-dogfood-32-task.md",
    "summary": "Explain that the example passes textual argument validation and that filesystem checks can still refuse it, including for a matching Go import path."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-32-task.md",
    "summary": "Define which review status selects, how it handles withdrawn attempts and unavailable handoffs, and how the notice interacts with an independently unclassified client failure."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "src/program/test-launch-writing.ts",
    "summary": "Add a configuration-to-brief-and-launch test and verify unchanged binding bytes so a dropped or misassociated example fails the suite."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "src/features/test-arguments.ts",
    "summary": "Use reachable CLI refusal reasons, including a named-command refusal after launch decoding, and assert stdout ordering and exit code 4."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-32-task.md",
    "summary": "Exercise hidden markers in independently unclassified reviews, capture ordered CLI output, and verify status from recorded handoffs in a separate invocation."
  },
  {
    "id": "F9",
    "severity": "minor",
    "file": "eslint.rules.layers.js",
    "summary": "Account for the Format-to-Features import ban, name the existing assertions, and budget for extractions under the size and documentation gates."
  },
  {
    "id": "F10",
    "severity": "minor",
    "file": "AGENTS.md",
    "summary": "Confirm that the fixed and kept launch-file artifacts may gain an optional field in a patch and require continued decoding of the old shape."
  }
]
```