# Dogfood-20: each step's cost, recorded per model (log format 4)

## Task

Slice B of [the coordinator plumbing plan](2026-12-04-coordinator-plumbing-plan.md),
which implements section 3 ("Cost") and section 4 ("The log format") of
[the design](2026-12-04-coordinator-plumbing-design.md), approved by the
owner on 2026-12-04, and the two test gaps of dogfood-19's review 6 that
the owner overruled and carried here ([the roadmap](2026-11-24-robustness-roadmap.md),
"Carried to dogfood-20"). Read the design's sections 3, 4 and 5 and its
"Adversarial review", and the plan's "Global constraints", "Review
Focus" and "Slice B", first; they are inside this worktree.

Today nothing records what a step cost. Claude's stream ends with one or
more `{"type":"result"}` lines; Codex's holds `{"type":"turn.completed"}`
lines with token counts. After this task, every step and every task
review records its cost in the log, in the batch that records its end,
and `status`, `task status` and the launch's printed result show it.

The code: batch F is built in `src/program/attempt-batch-f.ts:40-66`
(`batchF`) and appended by `src/program/attempt-run.ts`; the raw file is
published by `publishAttempt` (`attempt-run.ts:146-160`); the task
review's record is appended in `src/program/task-review-record.ts:65-90`;
format levels are in `src/domain/log-format.ts`, `knownLogVersion` in
`src/domain/store-version.ts:127`; the clients' decoders are
`src/format/claude.ts` and `src/format/codex.ts`; the reviewer's pinned
model is `verifiedReviewProfile.model` (`src/domain/profiles.ts:54`).

### Input domain

Raw files of any size published by a step or a task review: Claude
streams with no result, one, or several (a running total that rises or
repeats), a last line cut off, lines after the last result, lines that
are not JSON or not UTF-8; Codex streams with no `turn.completed` (a run
cut off by the usage limit), one, or several; any field of a cost event
missing, `null`, negative, fractional where an integer is meant, above
`Number.MAX_SAFE_INTEGER`, or not a number. Logs at format 1, 2 and 3.
Sessions whose attempts were ended by the owner (`step-ended`) and so
have no end batch.

Out of scope (do not build): `tl await` and `LauncherRecorded` (slice C);
any change to what the ledger charges; dollars for Codex; reading cost
from a `.streaming` file for `step-ended`.

### Owner rulings for this task (do not reopen)

1. **Format 4.** Add `coordinatorFormat = 4` to `src/domain/log-format.ts`
   with `StepCostRecorded` its only event in this slice, and set
   `knownLogVersion` to 4. No existing event's format changes. A batch
   holding `StepCostRecorded` raises a log at 1, 2 or 3 to 4 in its own
   transaction, as the existing rule does for 3.
2. **The event.** `StepCostRecorded { opId, client, reported }` in
   Domain, `client` the existing `Client`, `reported` one of:
   - `ClaudeCost { results, endedOnResult, dollars, byModel }`: `results`
     the count of result lines that decoded; `endedOnResult` true when
     the stream's last non-empty line is the last decoded result;
     `dollars` the last decoded result's `total_cost_usd`, absent when
     that field is missing or invalid; `byModel` one entry per key of the
     last decoded result's `modelUsage`, in the order the JSON gives,
     each `{ model, inputTokens, cacheReadInputTokens,
     cacheCreationInputTokens, outputTokens, thinkingTokens, costUSD }`,
     every field after `model` optional and absent when missing or
     invalid. An empty `modelUsage` or none gives an empty `byModel`.
   - `CodexCost { turns, model, tokens }`: `turns` the count of
     `turn.completed` lines that decoded; `model` the pinned
     `verifiedReviewProfile.model`; `tokens` the sums over those turns of
     `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`,
     `output_tokens` and `reasoning_output_tokens`, each absent when no
     turn carried it validly.
   - `CostUnreported { reason }`, `reason` either `noCostEvent` (a
     Claude stream with no decoded result; a Codex stream with no
     decoded `turn.completed`) or `rawUnreadable` (reading the published
     raw file failed).
   Field names keep each client's own spelling (design section 3,
   finding 6): Claude's camelCase, Codex's snake_case. A valid dollar
   amount is a finite number at least 0; a valid token count is an
   integer from 0 to `Number.MAX_SAFE_INTEGER`; a sum of token counts
   that would pass that bound is left out, like an invalid field. Invalid
   or missing fields never fail the step.
3. **Where it is decoded.** Format decodes the cost lines from the raw
   file's bytes, split on `\n` (a final line without one counts), each
   line decoded on its own; a line that is not UTF-8 or not JSON, or not
   a result or turn event, is skipped and is not a result. Features
   derives `reported` from the decoded lines. Program reads the
   published raw file through the existing `stateFiles` read, never
   the stream as shown and never the `.streaming` file.
4. **Where it is recorded.** For a step, `StepCostRecorded` is in batch
   F, right after `ReportRecorded`, before the plan's extras. For a task
   review, it is in the same append as `TaskReviewRecorded`, right after
   it. A failed read of the raw file records `CostUnreported
   { reason: rawUnreadable }` and does not fail or change the step.
5. **What prints it.** `AttemptRecorded` gains `cost`, the `reported`
   value. `TaskReviewRecorded` as printed does not change (design
   section 1).
6. **`status`.** The report gains `costs`, for the open session only
   (empty with none open): `attempts`, one entry per attempt in log
   order, `{ opId, role, cost }`, where `cost` is the recorded `reported`
   or `{ "_tag": "CostUnrecorded" }` when the attempt has no
   `StepCostRecorded` (ended by the owner, still running, or recorded
   before this release); and `totals`, by client: `claude { dollars,
   attempts, withoutDollars, unreported, unrecorded, byModel }` and
   `codex { attempts, unreported, unrecorded, tokens }`. `dollars` sums
   every Claude attempt's `dollars`, `withoutDollars` counts the Claude
   attempts that reported none, `byModel` sums each model's fields across
   attempts, `tokens` sums Codex's fields. Codex attempts never count as
   missing dollars. The status output contract in `src/facade/README.md`
   documents these fields.
7. **`task status`.** Each review it lists gains `cost`, as in ruling 6's
   `attempts`.
8. **The carried test gaps** (dogfood-19 review 6, overruled by the
   owner as test-strength gaps). The live `--follow` fixture
   (`test/program/launch-output-fixtures.ts`) writes only its first line,
   waits until the stderr sink has that line, then writes the rest; and
   the quiet `review` and quiet `task review` runs
   (`test/program/launch-output-steps.test.ts`) get the three-line
   fixture with the non-UTF-8 line, with their exact stderr assertions
   kept.
9. **Test evidence as in dogfood-19.** The implementer writes each test
   before its code but cannot run Vitest: the session's check commands
   are `bun run docs` and `bun run check`. The owner runs the full suite
   after each step, and each reviewer judges by reading whether a test
   fails on its counterexample.

### Fixtures

`test/fixtures/cost/` holds trimmed copies of real streams, committed by
the coordinator on 2026-12-05. Each keeps the cost-bearing lines exactly
except that message text and `permission_denials` were replaced
(`[elided]`, `[]`), since the streams belong to other projects; a
synthetic `system` and `assistant` line stand in for the rest. Do not
edit them; add synthetic fixtures beside them for the invalid-field
cases.

| File | Source | Expected |
|---|---|---|
| `claude-two-models.jsonl` | tarlatan dogfood-18a correction 3 | 1 result; dollars 2.6301579999999993; two models, Opus output 36029, Haiku output 9505; `endedOnResult` true |
| `claude-seven-rising.jsonl` | Pinnule `mx4ulxc2-w7u0im` | 7 results; dollars 3.3736590000000004 (the last, not the sum 20.65); Opus output 50487 |
| `claude-seven-repeated.jsonl` | Pinnule `mx6d5d5p-3s6m8t` | 8 results, a total repeated seven times; dollars 31.888403699999984; Opus output 266618, Sonnet output 81089 |
| `claude-flushed.jsonl` | Pinnule `mx7w4lmd-gj8bwh` | 7 results, five flushed together with empty since-last costs; dollars 18.996318; Opus output 345056 |
| `claude-trailing-assistant.jsonl` | the two-models result, then a synthetic `assistant` line | `endedOnResult` false; the rest as two-models |
| `claude-cut-last-line.jsonl` | seven-rising with its last line cut in half | 6 results; dollars 3.2989424000000005 (the sixth); `endedOnResult` false |
| `codex-one-turn.jsonl` | tarlatan task review `mx8z64so-yp0oup` | 1 turn; `input_tokens` 1114690, `cached_input_tokens` 1020160, `output_tokens` 8084, `reasoning_output_tokens` 720, `cache_write_input_tokens` 0 |
| `codex-usage-limit.jsonl` | tarlatan `mx19veyg`, cut off by the usage limit | `CostUnreported { reason: noCostEvent }` |

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| Each fixture gives the expected value in the table above, `byModel` compared whole. | Summing dollars over results; taking the first result; reading `usage` in place of `modelUsage`. |
| A stream whose last result has `total_cost_usd` `null`, `-1`, `"3"` or missing gives `dollars` absent and the rest unchanged; a model whose `outputTokens` is `1.5`, `-1`, `2**53` or missing gives that field absent and its other fields kept. | Failing the step; recording 0; dropping the model. |
| Two Codex turns sum each field; a field present in only one turn is that turn's value; a sum above `Number.MAX_SAFE_INTEGER` is left out. | Taking the last turn; a field absent because one turn lacked it; an unsafe integer recorded. |
| A raw file with a line that is not UTF-8 before the result still gives the result's cost. | Failing the whole decode on one line. |
| A step's batch F holds `Finished`, `ReportRecorded`, `StepCostRecorded` in that order, in one append, and the task review's append holds `TaskReviewRecorded` then `StepCostRecorded`. | A separate append; the cost before the report. |
| A raw file whose read fails records `CostUnreported { reason: rawUnreadable }`, and the step's outcome and other events are what they would have been. | Failing the step; recording `noCostEvent`. |
| A log at 1, 2 and 3 is raised to 4 by the first batch holding `StepCostRecorded`, inside that append; a log at 4 reads as 4; a release that knows 3 refuses it: `decideStoreVersion` with a known version of 3 gives `StoreNewer { found: 4 }`, as `test/runtime/project-log-levels.test.ts:128-139` checks a known version of 2 against a log at 3. | Raising outside the transaction; a wrong `knownLogVersion`. |
| `AttemptRecorded.cost` equals the `reported` of the `StepCostRecorded` whose `opId` is the result's. | Another attempt's cost. |
| `status` with an open session of an implement (Claude, $2), a review (Codex), an attempt ended by the owner and a correction (Claude, no dollars) shows four `attempts` in log order with the third `CostUnrecorded`, and totals `claude { dollars: 2, attempts: 2, withoutDollars: 1, unrecorded: 0 }`, `codex { attempts: 1, unrecorded: 0 }`, and one unrecorded attempt counted under its client. | Counting Codex as missing dollars; omitting the owner-ended attempt; summing across clients. |
| `task status` shows each review's cost; a review recorded before this release shows `CostUnrecorded`. | A missing field for old reviews. |
| The carried `--follow` fixture: an implementation that collects three lines before writing any fails the live test (the test's fake client blocks after its first line until the sink has it). The quiet review and task review runs assert the exact stderr with the non-UTF-8 line present in the client's output. | Writing every line before waiting; quiet runs without that line. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/store-version.ts`,
   `src/domain/project-event.ts`, `src/program/status-report.ts`,
   `src/program/task-status*.ts`, `src/format/task-status.ts`, and their
   tests, and `test/runtime/project-log-levels.test.ts`.
3. Test-first (ruling 9). Run `bun run docs` and `bun run check`. Put new
   cases in focused test files; the 250-line limit applies to tests too.
4. Documentation: the Domain README (the event and format 4), the
   Format and Features READMEs (the decoders and the derivation), the
   Program README (where it is recorded), `src/facade/README.md` (the
   status output contract, `AttemptRecorded.cost`, `task status`),
   `docs/how-it-works.md` where it lists what a launch records, and
   CHANGELOG lines under "Unreleased" stating that the first v0.3.0
   launch moves a log to format 4 and v0.2.x then refuses it.

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: tests that compare a
  whole batch F, a whole task review append, `knownLogVersion`, the
  `status` report's fields or `task status`'s output.
- TSDoc on every export; Effect modules in new code; no casts,
  lint-disable comments or non-null assertions; no changes to lint
  configuration, check scripts, `package.json`, `bun.lock` or CI.
- Do not commit. Run no `git` yourself other than `git status` and
  `git diff`, except inside a test's own temporary repository; the git
  that the configured check commands run is theirs and allowed. Do not
  start `claude` or `codex`; never read or print a credential.
- Bash runs only the configured commands. Read and edit files in the
  worktree with Read, Edit and Write; a Bash refusal of such an action
  means use those tools. A refusal of the effect itself (a path outside
  the worktree, a protected path, a denied command's purpose) is a
  stop: quote it and stop. Do not delete files; list any file to delete
  in the handoff.

### Done when

- Every fact in the table has its test, written before its code.
- `bun run docs` and `bun run check` pass.
- The handoff lists every file changed, every existing test changed and
  why, and anything left undone with its reason.
