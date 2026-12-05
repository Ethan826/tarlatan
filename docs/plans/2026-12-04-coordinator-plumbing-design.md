# Coordinator plumbing: quiet launches, `await` and step cost (design for v0.3.0)

Status: approved by the owner (2026-12-04), with the builder check's and
the adversarial review's fixes. Approaches approved by the owner on
2026-12-04: a quiet stdout by default with `--follow`, `tl await` on
the project log, and cost recorded in the log at the step's end.

This is the first of v0.3.0's three projects (assisted-cycle plan,
"v0.3.0's scope and the TTY gate"). The shared session record (`tl
check`, the logged change) and authority (the delegation event, the TTY
gate) get their own designs after it.

## Intent

The coordinator, a Claude session that drives `tl` for the owner, runs
every launch the same way today: redirect stdout to a file, read its
tail, and poll `tl-watch` to learn whether the step ended. Three things
make that slow, costly or wrong:

1. A launch prints the client's whole event stream on stdout, then its
   result. A coordinator that forgets the redirect floods its context
   (Waxwing-1, 2026-11-24: the owner interrupted a review, and the
   session could only close interrupted). Pinnule I1 asks for stdout to
   hold only the result.
2. Nothing tells the coordinator a step has ended except polling. The
   stopgap `tl-watch` reads the stream and took a mid-step `result` (the
   agent waiting on a background command) for the end (Pinnule, 12-02).
3. No one knows what a step cost. The ledger charges every step at its
   estimate; the dollars Claude reports are read by hand from the raw
   file, if at all (Waxwing-2 item 2, durable-effect 19).

## Goals

- G1. A launch's stdout is one JSON object, its result, whatever the
  client printed. The stream stays in the raw file, as today.
- G2. `--follow` shows the stream as it arrives, on stderr, for an owner
  watching at a terminal.
- G3. `tl await` blocks until a launched step has ended and prints the
  same JSON the launch printed; it ends, with a typed failure, when the
  step can no longer end on its own.
- G4. Each step's cost, as its client reported it, is recorded in the
  project log in the same batch as the step's end, and `status` shows it
  per step and per session. The launch's JSON carries it too.
- G5. The same for `task review`: quiet by default, `--follow`, awaitable,
  cost recorded and shown by `task status`.

## Non-goals

- A detached launch (`tl implement --detach`). It would need tarlatan to
  daemonize while holding the project lock, against "tarlatan never
  signals". The coordinator backgrounds the launch itself and awaits it.
- Changing what the ledger charges. Grants keep their estimates; the
  recorded cost is evidence, not an input to admission. Recalibrating
  the estimates from it is a later question.
- Dollars for Codex. Codex reports tokens only.

## Anti-goals

- A price table inside tarlatan to turn Codex tokens into dollars. It
  would be stale on the first price change and wrong with no error.
- An `await` that decides a step ended from the client's stream. Only
  tarlatan's own end record says the step ended (the trap `tl-watch` fell
  into).
- An `await` that can wait forever on a launch that will never record its
  end, with no way to tell.

## Constraints

- The CLI's printed JSON, its flags and exit codes, and the log format
  are the compatibility surface (roadmap, "Versioning"). v0.3.0 is a
  minor release: it may change them, with a changelog entry, and a log
  written by it must be refused, never misread, by v0.2.x.
- The log's format levels (`src/domain/log-format.ts`): every new event
  is classified; the first event that needs a new format raises the log
  inside its append's transaction.
- `status` and `next` open the state read-only and take no lock; `await`
  joins them.
- House rules: readable-functional-code (250-line modules, 80 columns,
  declaration budgets), the layer rules in AGENTS.md.

## Approaches

Output (G1, G2):

- **Quiet by default, `--follow` to stderr (chosen).** Matches the
  roadmap row ("the client stream to a file by default") and removes the
  failure in intent 1 instead of documenting it. Breaks anyone reading
  the stream from stdout; the coordinators redirect and tail, and
  `tl-watch` reads the state directory's files, so neither breaks.
- A `--json` flag keeping today's default. No CLI change, but every
  coordinator must remember the flag, and forgetting it is the failure
  in intent 1.

Waiting (G3):

- **`tl await` polling the project log read-only (chosen).** Decided by
  tarlatan's own end records; no lock, nothing written.
- A detached launch mode. Rejected above (non-goals).

Cost (G4):

- **Recorded in the log at the step's end (chosen).** Survives a deleted
  raw file; one read for `status`. Needs a new event, so a log moves to
  format 4 on its first v0.3.0 launch.
- Derived by `status` from the raw files each time. No format change,
  but wrong or empty once a raw file is deleted or replaced.

## Design

### 1. Output

`implement`, `review`, `correct` and `task review` print nothing on
stdout while the client runs, then one JSON object (the result, below).
The client's lines go to the raw file exactly as today. (`retry` and
`back-up` launch nothing; the owner launches the step afterwards.)

Once the operation's intent is in the log, the launch writes one line
to stderr, the JSON object `{"_tag":"Launching","opId":"<opId>"}`, so a
coordinator that backgrounded the launch learns the id to await
(builder check, question 2; the coordinator's call). Before that point
nothing is awaitable: the launch may still be refused.

`--follow` (accepted by each of those commands) writes each decoded line
of the client's stream to stderr as it arrives, with today's notice for
a line that is not UTF-8. Stdout is still the one JSON object.

The result printed by a step launch, `AttemptRecorded`, gains three
fields beside `opId`, `grantId` and `outcome`: `rawPath`, `handoffPath`
(the files `ReportRecorded` names) and `cost` (section 3).
`AttemptRecorded` is Program's result, not a log event, so the log is
unchanged by this. `task review` keeps printing its `TaskReviewRecorded`
event unchanged; its cost is shown by `task status` (the coordinator's
call: no change to a printed log event).

Failures stay on stderr with exit 1, usage errors exit 2, as today.

### 2. `tl await`

```
tl await [<opId>] [--timeout <seconds>]
```

Reads the log read-only, takes no lock, writes nothing, like `status`.

Which operation: the given `opId`, which must be a step attempt or a
task review in the log (else `AwaitOpNotFound`). With none: among the
incomplete step attempts of the open session and the incomplete task
reviews, those with a `LauncherRecorded` whose launcher is seen alive
in this call's `ps` listing; `AwaitNothingRunning` when there is none,
`AwaitAmbiguous` (listing the op ids) when there are several. Unknown
liveness never makes a candidate: a crashed task review, which no
command ends, or one whose start time was never recorded, is never
chosen by default, so it cannot block later calls (adversarial review,
finding 1). Since every launch, `task review` and `step-ended` holds the
project lock for its whole run, at most one launcher is alive at a time.
When `ps` fails during selection, `await` with no `opId` fails with
`AwaitLivenessUnavailable`. The recommended use is `await <opId>` with the
id the launch announced.

Before waiting, `await` refuses an operation it could wait on forever:
one with no `LauncherRecorded` (launched by v0.2.x, or before the
upgrade) or one whose launcher's start time was not recorded, unless
`--timeout` is given (`AwaitLauncherUnknown`). An operation already
ended is printed at once.

The launcher. A new event, `LauncherRecorded { opId, pid, startedAt }`,
is appended in the same batch as `Intended` (and as `TaskReviewIntended`
for a task review): the pid of the `tl` process that runs the launch and
its start time in epoch seconds, read from `ps -o lstart` run with
`TZ=UTC0`, or absent when it could not be read. Today's `Launched`
records `lstart` text in the system's time zone, which a time-zone
change during a long step alters for the same live process; epoch
seconds in UTC do not change (adversarial review, finding 3). On Linux,
procps derives `lstart` from the boot time, which moves when the clock
is stepped, so start times are compared within `startTimeSlackSeconds`
(2). The wrappers `exec` bun, so the pid is the process that appends
the end (checked live on a Pinnule launch).
Only that process appends the operation's end. The client's process
group (`Launched.pgid`) is not this process: the client can exit while
`tl` is still taking the end snapshot and publishing the files.

The loop, every `awaitPollMillis` (2,000 ms):

1. Read the log; a failed read ends `await` with that failure on
   stderr and exit 1, as `status` does. If the operation has its end record (`Finished` with
   `ReportRecorded` for a step, `TaskReviewRecorded` for a task review),
   print the launch's result JSON, rebuilt from the log, and exit 0.
2. If the owner recorded the step's end (`StepEndedByOwner`), exit 1
   with `AwaitEndedByOwner`.
3. Check the launcher: alive means a process with its pid exists, its
   start time is within `startTimeSlackSeconds` of the recorded one (amended
   2026-12-05 by dogfood-21's task, finding F5), and its state is not a zombie
   (`ps` state `Z`, which needs a `stat` column the listing does not
   have today). An exited launcher its parent has not yet reaped
   still shows in `ps` with the same pid and start time; without the
   state check `await` would wait on it until it is reaped, forever
   for a parent that never reaps (oracle 2 below). If the launcher is gone,
   read the log once more: an end record found there is printed as in
   step 1, an owner's end record ends as in step 2; otherwise exit 1 with `AwaitLauncherGone`, naming `status` and
   `step-ended` for a step attempt and `task status` for a task review.
   If `ps` fails, the launcher's liveness is unknown this round and the
   loop continues, but after `awaitPsFailureLimit` (5) consecutive
   failures `await` exits 1 with `AwaitLivenessUnavailable` and the last
   failure: `decodePs` fails a whole listing on one row it cannot read,
   so a failure can persist (adversarial review, finding 2). The start
   time is recorded here, by the refusal above, except for an
   operation awaited under `--timeout` without one, which skips this
   check and waits on the end record until the timeout (amended
   2026-12-05 by dogfood-21's task, finding F5).
4. If `--timeout` has passed, exit 1 with `AwaitTimedOut`, carrying what
   the last read showed. With no `--timeout`, there is no limit.

Why the second read in step 3 is decisive: the launcher appends the end
batch, whose transaction commits before the launcher can exit, so an
end record the launcher wrote is visible to any read that starts after
the launcher was seen gone. A launcher seen gone with no end record on
a later read never wrote one.

A launcher killed or crashed mid-launch is the case `step-ended` and
`close --interrupted` exist for; `await` names them and does nothing.

What `await`'s success means: the step ended and its report is in the
log. The launch itself prints its result only after settling the
ledger again (`afterSettled`, `src/program/attempt.ts`), which can still
fail; the launch then exits 1 while `await` has exited 0. That failure
is the ledger's, is shown by `status`, and does not change the step's
recorded outcome (builder check, question 7; accepted by the
coordinator, since the step's result is what the coordinator waits
for).

### 3. Cost

A new event, `StepCostRecorded { opId, client, reported }`, is appended
in the end batch (with `Finished` and `ReportRecorded`, or with
`TaskReviewRecorded`). `reported` is one of:

- `ClaudeCost { results, endedOnResult, dollars, byModel }`: `results`
  is how many result events the stream held; `endedOnResult` whether
  the last line of the stream was that last result, so a client that
  died after a mid-step result, or a cut-off last line, shows as a
  possible undercount (adversarial review, finding 5); `dollars` from
  the last result; `byModel` lists, for each model in its `modelUsage`,
  its token counts and `costUSD` under Claude's own field names
  (`inputTokens`, which excludes cache reads, `cacheReadInputTokens`,
  `cacheCreationInputTokens`, `outputTokens` and `thinkingTokens`).
- `CodexCost { turns, model, tokens }`: the count of `turn.completed`
  events, the model the reviewer environment pins, and the summed token
  counts under Codex's own field names (`input_tokens`, which includes
  cached input, `cached_input_tokens`, `cache_write_input_tokens`,
  `output_tokens` and `reasoning_output_tokens`, the last part of the
  output by OpenAI's convention).
- `CostUnreported`: the stream held no event with a cost: a crash, a
  launch that never started the client, or a Codex run cut off by its
  usage limit (`turn.failed` with no `turn.completed`; all three such
  streams on disk).

The two clients count tokens differently (Codex's input includes cached
input, Claude's excludes cache reads), so each keeps its own fields;
any comparison across clients is the learning report's job, with that
difference stated (adversarial review, finding 6).

Which events. Checked on 2026-12-04 against the raw streams in
`~/Desktop/tarlatan-state`, `~/Desktop/pinnule-state` and
`~/Desktop/durable-effect-state` (builder check, question 1):

- Claude: the `{"type":"result"}` lines. A stream may hold several (the
  agent waiting on a background command gets another turn), numbered by
  `result_index`. `total_cost_usd` is a running total for the run: in
  all 18 multi-result streams the builder found it rises or holds and
  never falls (Pinnule `mx4ulxc2-w7u0im`: seven results from 2.32 to
  3.37; two Pinnule streams repeat one total seven and six times), and each
  increase equals that result's `model_usage_since_last_result` cost.
  `usage` covers only the stretch since the previous result, and the
  last result's `modelUsage` holds the run's cumulative tokens and
  cost per model (in `mx4ulxc2-w7u0im` its output tokens, 50,487, equal
  the sum of the seven `usage.output_tokens`). So the cost is read from
  the last result alone: `dollars` from its `total_cost_usd` and
  `byModel` from its `modelUsage` entries with their `costUSD`.
  (Amended 2026-12-05 by dogfood-20's task, finding F3: no separate
  cross-model `tokens`; `status` sums `byModel`.)
  Summing the results would count the same dollars up to seven times.
  `usage` is not used for tokens. In 12 of 239 Claude streams on disk
  the last `modelUsage` holds more output tokens than the summed
  `usage`: in two, the difference is a subagent model (in
  `mx8cvs02-d3c45v.mx8ea7v3-yby2l4`, Opus's 36,029 plus Haiku's 9,505
  make 45,534); in ten there is one model and no explanation found
  (some with `api_retry` events, some without). `usage` also does not
  always cover only the stretch since the previous result: in Pinnule
  `mx7w4lmd-gj8bwh` five results flushed together have `usage` while
  their since-last cost is empty and the total does not move. The
  `costUSD` of the last `modelUsage` sums to `total_cost_usd` in every
  stream, so `modelUsage` is the record that agrees with the dollars
  (adversarial review, finding 7).
- Codex: each `{"type":"turn.completed"}` line, `usage` with
  `input_tokens`, `cached_input_tokens`, `cache_write_input_tokens`,
  `output_tokens` and `reasoning_output_tokens`, summed over the turns
  (one per `codex exec` in every stream seen).

A field that is missing, or not a finite non-negative number (a safe
integer for a token count), is left out and never fails the step; a
result line that does not decode counts as no result, and
`endedOnResult` is then false. Cost is read from
the published raw file's bytes after the step ends, never from the
stream as shown.

A correction to the record: the roadmap's "Follow-ups from dogfood-18a"
says correction 3's stream "ended with a $0.0087 `result` after the
$2.62 one". That stream (`mx8cvs02-d3c45v.mx8ea7v3-yby2l4`) holds one
result, of $2.63; $0.0087 is the Haiku share inside its `modelUsage`.

`status` adds, for the open session, each attempt's cost beside its
outcome and the session's totals by client: for Claude, dollars and
tokens; for Codex, tokens. Two kinds of attempt are counted apart by
client, so a total never hides a missing step: one recorded as
`CostUnreported`, and one with no cost record at all because it never
reached the end batch (ended by the owner with `step-ended`, or still
running; Waxwing's `mwvbtkkl-t3r0ol` has only a `.streaming` file).
Codex's lack of dollars is not counted as missing (builder check,
question 6; adversarial review, finding 4). `step-ended` records no
cost: reading the partial stream is left for later.
`task status` shows each task review's cost.

### 4. The log format

`LauncherRecorded` and `StepCostRecorded` need format 4
(`coordinatorFormat` in `log-format.ts`), so the first v0.3.0 launch
raises a log to 4 and v0.2.x then refuses it with `StoreVersionNewer`.
The release notes say so: a target upgrades between sessions and does
not go back. `knownLogVersion` becomes 4.

### 5. Why per model: the learning record

The owner asked (2026-12-04) for a learning aspect: the correlation
between a task's rounds, the model chosen for each role and the nominal
cost, to choose tools better over time. This design records the facts
that analysis needs and cannot recover later from the log: each step's
role, its model breakdown and its cost, beside the rounds and outcomes
the log already holds. The analysis itself (what it reports, across
which projects, and whether it feeds a recommendation) is a separate
item, proposed for after this design. The raw files already on disk
(about 240 Claude and 236 Codex runs across five state directories)
can seed it without waiting for new data.

## Adversarial review (2026-12-04)

The procedures reviewed: `await`'s selection and stop rule (section 2)
and the cost rule (section 3).

### Claims ledger

| Claim | Backing |
|---|---|
| A1. `await` exits 0 only when the operation's end record is in the log | By construction (it prints only a record it read); a test with a fake log |
| A2. `AwaitLauncherGone` only when the launcher exited and no end record exists or ever will | Argument: the end batch commits (WAL, `BEGIN IMMEDIATE`) before the launcher exits, and each read is its own transaction (`src/runtime/state-read-snapshot.ts`), checked by the adversarial reviewer. Oracle 2 assumes this rather than testing it. Start times in UTC epoch seconds with slack (finding 3); to be tests with a fake process table |
| A3. `await` ends whenever the launcher ends and `ps` works | Oracle 2, with the zombie rule; without it a counterexample (an unreaped launcher) |
| A4. With no `opId`, `await` never picks an operation that cannot end | Argument: only a launcher positively seen alive is a candidate (finding 1 fixed); a test with a crashed task review and a start-time-less one in the log |
| A5. `await` never waits forever with no way to tell | Argument: refused up front without a launcher start time unless `--timeout`; `ps` failing `awaitPsFailureLimit` times in a row ends it (finding 2 fixed); a launcher alive but hung waits (it may still end), which `--timeout` bounds; to be tests |
| C1. Claude's `total_cost_usd` of the last result is the run's dollars | Oracle 1: over 239 Claude streams it never falls and equals the sum of `model_usage_since_last_result` costs in all 18 multi-result streams |
| C2. The last `modelUsage` holds the run's tokens per model | Partly: its `costUSD` sums to `total_cost_usd` in every stream (adversarial reviewer); its tokens exceed the summed `usage` in 12 streams, two by a subagent model and ten unexplained. Taken as the client's own account, not proven complete |
| C3. Codex's tokens are the sum of `turn.completed` usage | Oracle 1: 236 Codex streams, each with one `turn.completed`; summing is untested on more than one |
| C4. A malformed or missing cost field never fails a step | Argument, not yet checked: to be a property test over arbitrary result lines |

### Restrictions

| Restriction | Why believed harmless | Challenge example |
|---|---|---|
| Liveness by pid, start time and state | `status` uses pid and start time already | A pid reused within the slack of the launcher's start reads as alive: `await` waits until its timeout |
| `await` and the launcher see the same pids | Both run from the coordinator's shell | On Linux, a sandbox that unshares the pid namespace (bubblewrap) gives `await` other pids; unverified, and Linux launches are v0.4.0 |
| Cost only from the end batch | Every finished step has one | A step ended by the owner has none (counted apart in `status`) |
| Only the launcher writes the end | Batch F is the launcher's (builder check confirmed) | A second `tl` writing the same op's end: none exists; a future command that does breaks A2 |
| Claude cost from the last result | Running total, oracle 1 | A client version that resets the total per result: C1 would undercount; the decoder keeps `results` so a later check can spot it |
| Codex cost by summing turns | One turn per `exec` | A Codex version whose `turn.completed` usage is cumulative would double-count; unseen on disk |
| `--timeout` absent means no limit | The coordinator chooses | A hung launcher with no timeout waits forever; documented, and A5's refusal does not cover it |

### Oracles

The scripts are `research/live/plumbing-cost-oracle-2026-12-04.py` (run with
the state directories as arguments) and
`research/live/plumbing-await-oracle-2026-12-04.py`.

- Oracle 1 (cost): every `*.raw.jsonl` in the five state directories
  (478 files: 239 Claude, 236 Codex, 3 Codex runs cut off by the usage
  limit), each line decoded as JSON. Checks: the total never falls; the
  last total equals the sum of the per-result increments; the last
  `modelUsage` output tokens against the summed `usage`. Results: no
  fall, no mismatch of dollars; 12 token differences (see C2). It did
  not read the 485 `.streaming` files, the cut-off cases.
- Oracle 2 (`await`): every schedule of up to five environment events
  (launcher appends its end, launcher exits, the parent reaps, the
  owner records the end, nothing), every pattern of `ps` failures on
  three checks, reaping prompt or late: 62,496 runs. Semantics checked
  directly: success only with an end record, gone only after the
  launcher exited with none, no endless wait on an exited launcher.
  Without the zombie rule it waits on an unreaped launcher; with it, no
  problem found. Bounded evidence; it assumes the commit-before-exit
  argument instead of testing it, models at most three `ps` failures,
  and does not model selection or start-time mismatch, which is why
  findings 1 to 3 below escaped it.

### The independent review

An Opus reviewer was asked to find a false statement or a missing case,
with the code and the five state directories. The coordinator checked
every finding before accepting it, and each is fixed in the sections
above:

1. The default selection counted unknown liveness as a candidate, so a
   crashed task review with no start time could block every later call.
   Fixed: only a launcher seen alive.
2. A `ps` that keeps failing made the loop wait forever. Fixed:
   `awaitPsFailureLimit`.
3. `lstart` text in the local zone changes for a live process when the
   zone changes, and on Linux when the clock is stepped. Fixed: UTC
   epoch seconds with slack.
4. An attempt ended by the owner has no cost record and could vanish
   from totals. Fixed: counted apart.
5. A client that died after a mid-step result records a partial cost as
   complete. Fixed: `endedOnResult`.
6. The token fields mean different things per client. Fixed: a record
   for each client under its own field names.
7. Several backings were wrong: the twelve token differences are not
   all subagents, `usage` is not always per stretch, the repeats were
   seven and six times, the three streams with neither are Codex
   usage-limit cutoffs, oracle 2 is circular for A1 and A2, and the
   `ps` listing has no state column. Each is corrected above.

Also fixed: a failed log read ends `await` with the failure, and an
owner's end record found on the re-read ends as `AwaitEndedByOwner`.

The reviewer found sound: the recorded pid is the process that appends
the end (the wrappers `exec` bun); a zombie keeps its pid and start time
on macOS; the WAL argument; no two launches can race, since all hold the
project lock.

Open items: the tests named in the ledger (to be in the plan); whether
`step-ended` should read the partial stream's cost (left for later);
Linux pid namespaces (v0.4.0).

The coordinator's decision: approve with the fixes above.

## What's left to the builder

- Module placement under the layer rules: the cost decoder belongs in
  Format beside `claude.ts` and `codex.ts`, the summing in Features,
  the await loop in Program, the launcher check through the existing
  `ps` capability, with a `stat` column added to its listing.
- How `await` rebuilds the printed result from the log.
- The exact JSON field names of `status`'s cost fields, following the
  status output contract's style.
- Splitting the work into dogfood tasks.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Waiting on a durable log by polling a read-only connection | SQLite's documented reader isolation (a read sees every transaction committed before it starts) | Faithful |
| Process identity by pid and start time, against pid reuse | The technique `status` already uses for `Launched` (`processEvidence`); procps' `lstart` | Faithful |
| Cost from the client's own reports, summed per result event | Claude Code's and Codex's stream formats, as observed above | Faithful; no estimate is made |
