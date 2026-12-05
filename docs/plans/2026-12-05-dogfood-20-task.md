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
review records its cost in the log, in the batch that records its end;
`status`, `task status` and a step's printed `AttemptRecorded` show it,
and the task review's printed `TaskReviewRecorded` does not change.

This task was reviewed with `tl task review` (run
`task-review.mxanzey5-sbe1bh`, ten findings; the review stopped early
when its sandbox refused a here-document, before it read the fixtures,
whose values the coordinator computed from the files). The rulings and
tests below answer each finding; the coordinator's calls among them were
approved by the owner with this revision.

The code: batch F is built in `src/program/attempt-batch-f.ts:40-66`
(`batchF`) and appended by `src/program/attempt-run.ts`; the raw file is
published by `publishAttempt` (`attempt-run.ts:146-160`); the task
review's record is appended in `src/program/task-review-record.ts:65-90`;
format levels are in `src/domain/log-format.ts`, `knownLogVersion` in
`src/domain/store-version.ts:127`; the clients' decoders are
`src/format/claude.ts` and `src/format/codex.ts`; the reviewer's pinned
model is `verifiedReviewProfile.model` (`src/domain/profiles.ts:54`).

### Input domain

Raw files published by a step or a task review, read whole into memory
as publication already reads them (`src/runtime/state-files.ts:53`;
finding F2: no bounded-memory promise): Claude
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
     that field is missing or invalid, never taken from an earlier
     result; `byModel` one entry per key of the
     last decoded result's `modelUsage`, in the order the JSON gives,
     each `{ model, inputTokens, cacheReadInputTokens,
     cacheCreationInputTokens, outputTokens, thinkingTokens, costUSD }`,
     every field after `model` optional and absent when missing or
     invalid. An empty `modelUsage` or none gives an empty `byModel`.
     There is no total of tokens across models; `status` sums `byModel`
     (finding F3, amending the design's extraction paragraph).
     `endedOnResult` ignores empty lines after the last result, since a
     stream normally ends with a newline (finding F3, amending the
     design's "anything after").
   - `CodexCost { turns, model, tokens }`: `turns` the count of
     `turn.completed` lines that decoded; `model` the pinned
     `verifiedReviewProfile.model`; `tokens` the sums over those turns of
     `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`,
     `output_tokens` and `reasoning_output_tokens`, each absent when no
     turn carried it validly.
   - `NoCostReported`: a Claude stream with no decoded result, or a
     Codex stream with no decoded `turn.completed`.
   - `CostRawUnreadable { reason }`: reading the published raw file
     failed, `reason` the read's message.
   These two replace the design's `CostUnreported` with a reason: two
   tagged classes need no closed vocabulary, so no lint list changes
   (finding F8).
   Field names keep each client's own spelling (design section 3,
   finding 6): Claude's camelCase, Codex's snake_case. A valid dollar
   amount is a finite number at least 0; a valid token count is an
   integer from 0 to `Number.MAX_SAFE_INTEGER`; a sum of token counts
   that would pass that bound is left out, like an invalid field. Invalid
   or missing fields never fail the step.
3. **Where it is decoded.** Format decodes the cost lines from the raw
   file's bytes, split on `\n` (a final line without one counts), each
   line decoded on its own as strict UTF-8; a line that is not UTF-8,
   even one that would be a valid event once its bad bytes were
   replaced, or not JSON, or not a result or turn event, is skipped and
   is not a result. A complete last event without a final newline
   counts. Features
   derives `reported` from the decoded lines. Program reads the
   published raw file through the existing `stateFiles` read, never
   the stream as shown and never the `.streaming` file.
4. **Where it is recorded.** For a step, `StepCostRecorded` is in batch
   F, right after `ReportRecorded`, before the plan's extras. For a task
   review, it is in the same append as `TaskReviewRecorded`, right after
   it. A failed read of the published raw file records
   `CostRawUnreadable` and does not fail or change the step. In this
   slice the format rises to 4 at a step's or task review's end append;
   slice C's launcher event will raise it at the intent (finding F4).
5. **What prints it.** `AttemptRecorded` gains `cost`, the `reported`
   value. `TaskReviewRecorded` as printed does not change (design
   section 1).
6. **`status`.** The report gains `costs`, for the open session only
   (empty with none open): `attempts`, one entry per attempt in log
   order, `{ opId, role, cost }`, where `cost` is the recorded `reported`
   or `{ "_tag": "CostUnrecorded" }` when the attempt has no
   `StepCostRecorded` (ended by the owner, still running, or recorded
   before this release); and `totals`, by client (the coordinator's
   calls, finding F5):
   - `claude { attempts, reported, withoutDollars, unreported,
     unrecorded, dollars, byModel }`. `attempts` counts every Claude
     attempt of the session; each is exactly one of `reported` (a
     `ClaudeCost`), `unreported` (`NoCostReported` or
     `CostRawUnreadable`) or `unrecorded`. `withoutDollars` counts the
     reported ones whose `dollars` is absent. `dollars` is a `Total`
     over the reported attempts' dollars; `byModel` maps each model to a
     `Total` per field.
   - `codex { attempts, reported, unreported, unrecorded, tokens }`, the
     same counts, `tokens` a `Total` per field. Codex never counts as
     without dollars.
   - A `Total` is `{ sum, from }`: `sum` the sum of the values present,
     `from` how many attempts gave one, so a field some attempts lack is
     shown as partial, never as a smaller whole. A token sum that would
     pass `Number.MAX_SAFE_INTEGER` is `{ "_tag": "TotalOverflowed",
     from }` in place of the `Total`; a dollar sum is a float and has
     no such case.
   - With no open session, `costs` is `{ "attempts": [], "totals":
     { "claude": <zero counts, dollars { sum: 0, from: 0 }, byModel {}>,
     "codex": <zero counts, tokens {}> } }`.
   The status output contract in `src/facade/README.md` documents these
   fields.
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
| A raw file with a line that is not UTF-8 before the result still gives the result's cost. A last result line holding one byte that is not UTF-8 inside an otherwise valid event is skipped, so the earlier result is the last and `endedOnResult` is false. A complete last result with no final newline counts; a malformed last line after a result makes `endedOnResult` false (finding F7). | Failing the whole decode; decoding leniently; dropping an unterminated last line. |
| A last result with invalid `total_cost_usd` after an earlier result with valid dollars gives `dollars` absent. A Codex turn with one invalid field beside valid ones keeps the valid ones. | Falling back to an earlier result's dollars; dropping the whole turn. |
| A step whose plan has an extra (a review's `FindingsRecorded`): the single append call of batch F holds `Finished`, `ReportRecorded`, `StepCostRecorded`, then the extra, the cost's `opId` and `client` the attempt's; the task review's single append holds `TaskReviewRecorded` then `StepCostRecorded` with its `opId` and `client: codex`. Counted at the injected log's `append`, not by reading the log back. | A separate append; the cost after the extras; another op's id. |
| On both paths, the raw file as published and the lines the client printed carry different costs (the injected publication records bytes that differ from the stream): the recorded cost is the published bytes'. A failed read of the published `.raw.jsonl`, after a successful publication, records `CostRawUnreadable`, and the outcome and other events are unchanged (finding F6). | Reading the shown stream; failing at the `.streaming` read; failing the step. |
| A Codex review cut off by its usage limit (the `codex-usage-limit.jsonl` fixture as the client's output) keeps the outcome it gets today and records `NoCostReported` (finding F6, the plan's Review Focus). | A cost decision that changes the outcome. |
| A log at 1, 2 and 3 is raised to 4 by the first batch holding `StepCostRecorded`, inside that append; an append of such a batch made to fail after its first row (a trigger, as dogfood-19's announcement test plants one) leaves the rows and the version unchanged; a log at 4 holding `StepCostRecorded` reopened through the production reader decodes the event equal to what was appended (finding F6); a log at 4 reads as 4; a release that knows 3 refuses it: `decideStoreVersion` with a known version of 3 gives `StoreNewer { found: 4 }`, as `test/runtime/project-log-levels.test.ts:128-139` checks a known version of 2 against a log at 3. | Raising outside the transaction; a wrong `knownLogVersion`. |
| Two launches with different known costs: each printed `AttemptRecorded.cost` equals the `reported` of the `StepCostRecorded` whose `opId` is its own. | Another attempt's cost. |
| `status` on a log with an earlier closed session holding a costed attempt, then an open session of: implement (Claude, $2, Opus output 10), review (Codex, input 100), correction 1 (Claude, ended by the owner, no cost record), review (Codex, `NoCostReported`), correction 2 (Claude, no dollars, Opus output 5): five `attempts` in log order, the third `CostUnrecorded`; `claude { attempts: 3, reported: 2, withoutDollars: 1, unreported: 0, unrecorded: 1, dollars: { sum: 2, from: 1 }, byModel: { Opus: { outputTokens: { sum: 15, from: 2 } } } }`; `codex { attempts: 2, reported: 1, unreported: 1, unrecorded: 0, tokens: { input_tokens: { sum: 100, from: 1 } } }`; the earlier session's attempt counted nowhere. | Counting Codex as missing dollars; omitting the owner-ended attempt; summing across clients or sessions; a model total not summed. |
| Two Codex attempts whose `input_tokens` sum passes `Number.MAX_SAFE_INTEGER` give `TotalOverflowed { from: 2 }` for that field and normal totals for the others. With no open session, `costs` is the zero value of ruling 6. | Wrapping or rounding the sum; a missing `costs`. |
| `task status` with three reviews of one task, two recorded with different costs and one incomplete, plus one recorded before this release: each recorded review shows its own cost, the old one and the incomplete one `CostUnrecorded` (finding F7). | A missing field; one review's cost shown on another. |
| The carried `--follow` fixture: an implementation that collects three lines before writing any fails the live test (the test's fake client blocks after its first line until the sink holds that exact line, and the test fails on its timeout). The quiet review and task review runs assert the exact stderr, and that the published raw file holds the non-UTF-8 line's bytes (finding F7). | Writing every line before waiting; quiet runs never sent that line. |

### Steps

1. Read `AGENTS.md` and follow it; load the vendored skills it names. Do
   not edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or `.claude/`.
2. Read the files named above, `src/domain/store-version.ts`,
   `src/domain/project-event.ts`, `src/program/status-report.ts`,
   `src/program/task-status*.ts`, `src/format/task-status.ts`, and their
   tests, and `test/runtime/project-log-levels.test.ts`. The release
   check against the real v0.2.3 (its `tl status` refusing a log at 4)
   is the coordinator's, after the session, since the release worktree
   is outside this one (finding F1).
3. Test-first (ruling 9). Run `bun run docs` and `bun run check`. Put new
   cases in focused test files; the 250-line limit applies to tests too.
4. Documentation: the Domain README (the event and format 4), the
   Format and Features READMEs (the decoders and the derivation), the
   Program README (where it is recorded), `src/facade/README.md` (the
   status output contract, `AttemptRecorded.cost`, `task status`),
   `docs/how-it-works.md` where it lists what a launch records, and
   CHANGELOG lines under "Unreleased" stating that a step's or task
   review's end moves a log to format 4 and v0.2.x then refuses it. The
   coordinator runs the comment-loss check (`bun run comments`) after the
   session; it is not a session command (finding F10).

### Rules

- Do not delete, skip or loosen any existing test or assertion; list
  each existing test you changed and why. Expected: tests that compare a
  whole batch F, a whole task review append, `knownLogVersion`, the
  `status` report's fields or `task status`'s output; and the three
  tests that stamp `knownLogVersion + 1` but expect `{ found: 4, known:
  3 }`, which become `{ found: 5, known: 4 }`
  (`test/runtime/project-log-version.test.ts:58`,
  `test/runtime/state-read-files-format.test.ts:78`,
  `test/runtime/state-read-files-format-refusals.test.ts:75`), keeping
  `test/domain/store-version.test.ts:87`'s separate cases for equal, an
  older readable format and the first unsupported one (finding F9).
  Adding the event to `ProjectEvent` needs its case in `formatNeeded`'s
  exhaustive match.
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
