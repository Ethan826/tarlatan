# dogfood-55: `tl overrule` takes any finding of the session

Owner approval (2026-12-27): rulings 1 to 3, the task as revised after the
Codex task review, and running it on the default schedule through the gate
review. The coordinator asks him again before the close, the landing and
any push to `assisted`. The landing waits for release 0.3.18 (ruling 3).

This is the third slice of dogfood-41a, the finding ledger
(`2026-12-13-dogfood-41a-design.md`, with the owner's answers in
`2026-12-25-dogfood-41-decisions.md`), and part of Q1 in
`docs/backlog.md`. It adds one event, which makes log format 6, and fixes
the three minor findings carried from dogfood-54's gate review. The slice
after it adds `tl change --settles` (see "Scope").

## The problem, as the code stands (c34a815)

- `overrule` takes only a finding of the review whose correction the
  session awaits (`overrulable`,
  `src/features/command-rules-rulings.ts:53`). Another review's finding is
  refused with `ReviewNotAwaited`. Once a correction has run, or a review
  has passed, any finding is refused with `WrongState`.
- So a finding the correction left out, one of a superseded review, and
  one a stopped review reported can never be given an answer. The ledger
  lists it as open or superseded for good. Two examples from tarlatan's
  own log: finding `my65rq5m-kr97d1:F2` of dogfood-54, which a logged
  change fixed, still reads "open"; and two majors of session
  `mxgdmkz3-a8uy3x`, `mxgjtfmf-6hf7lo:F1` and `F2`, read "superseded".
- The case is not frequent. In the 71 sessions closed before dogfood-54,
  with 852 findings, 30 are open and 2 superseded. All 30 are of the last
  review of their session that raised any, so those two majors are the
  only ones an earlier review left behind. It matters because 41b's close
  rules will block on findings that nobody disposed of, and need a way to
  dispose of them.

## The task

`tl overrule <reviewOpId>:<findingId> --note <reason>` accepts every
finding in the open session's ledger. An overrule of the awaited review's
finding stays as it is. An overrule of any other finding appends a new
event, `FindingOverruledElsewhere`, and changes what the ledger says of
that finding and nothing about which commands may run.

## Input domain

- The open session, in any state in which `ruling add` runs today, that is
  with no incomplete attempt. With no session open, or with an incomplete
  attempt, the state rule alone refuses, with `WrongState`, and the finding
  is not looked up. A held restore keeps today's contract: `RestoreHeld` is
  listed with the command's other refusals (dogfood-14, ruling R2).
- A finding is known when the ledger lists it: a finding of any review of
  the session that left a report, on any line, by the four cases of
  dogfood-53's "Input domain". Its handoff is read when the ledger would
  read it, with the same reader and the same decoder for each case. The
  lookup gives the `Finding` itself, since the ruling's text quotes its
  summary and a ledger entry holds none. Task-review findings, and
  findings of another session, are not known.
- "The awaited review" means what it means to `overrule` today: a review
  that asked for changes awaits its handoff (`awaitsCorrection`). A review
  its reviewer stopped is not one, though `correct` may follow it.
- A bare id keeps today's meaning and refusals: it names a finding that the
  awaited review recorded in `FindingsRecorded`, and nothing else. An
  awaited review from before that event has none, so its findings are named
  by qualified id and take the new event. Such a review still cannot pass
  by overrules, as today.
- A record that lists one id twice has two entries. One overrule covers
  both, since it names an id.
- A log at format 1 to 5 is read and written as today until the first
  `FindingOverruledElsewhere`, which raises it to 6 in its own append.

## Rulings

Rulings 1 to 3 are the owner's (2026-12-27). The others are the
coordinator's. All are settled.

1. (Owner.) The rest of 41a is two sessions, not one. This one adds the
   overrule. The next adds the settlement, which needs rules this one does
   not: which change a tree still holds after a back-up, and which review
   saw it.
2. (Owner.) `next` keeps its one `overrule` line. With a review awaited,
   the line names the finding it names today. With none, it names the first
   finding of the ledger that is open or superseded and whose id may be
   offered as an argument, or the placeholder when there is none. "Awaited"
   here is `awaitsCorrection`. Today `next` picks the finding from the
   review it displays, which falls back to the last review on the line
   (`src/program/next-lines.ts:75`); that fallback stays for the display
   and goes from the choice. Dogfood-54's ruling 3 left it to this slice to
   show the command; one line for each finding would make the text long.
3. (Owner.) Release 0.3.18, with dogfood-54, before this slice lands. After
   it lands, `main` holds format 6, and the next release has to be 0.4.0.
   Tarlatan's own sessions then run from the newest release worktree until
   0.4.0 (owner, 2026-12-25), so without 0.3.18 they lose what dogfood-54
   added.
4. (Design 41a, "Overrule, of any finding".) The new event is
   `FindingOverruledElsewhere`, with the same fields as `FindingOverruled`.
   It needs format 6. A release that knows only format 5 refuses such a
   log with `StoreVersionNewer`, and does not misread it. No existing event
   gains a field.
5. An overrule elsewhere changes no command rule. `reviewPasses`,
   `standingGateOf`, the re-review after an overrule, the schedule and the
   close rules read `FindingOverruled` alone, as today. The `RulingAdded`
   beside it counts as any ruling does, so `ruling add --supersedes` may
   name it.
6. From ruling 5 follows one case to handle. A finding is overruled
   elsewhere, and a back-up then makes its review the awaited one. The
   ledger still reads "overruled", but the close rules do not count it. So
   `overrule` accepts that finding again, and appends `FindingOverruled`.
   `FindingOverruledAlready` refuses a finding that has an overrule of the
   kind about to be appended, and an overrule elsewhere of a finding that
   has either kind.
7. In the ledger both events give "overruled". The ruling and the note are
   those of the last one in the log. `tl account`'s justification lines
   read the same: a finding overruled either way is not "not overruled".
   The words, the order of the dispositions and the JSON shapes stay as
   they are.
8. `overrule` appends `RulingAdded` and the event in one batch, as today,
   with today's text for the ruling (`overruleText`), so every later brief
   lists it. The command prints the event it appended and exits 0, for
   either event; `src/facade/cli-run.ts:130` encodes `FindingOverruled`
   alone. The brief of a review since the last one also shows it among the
   rulings on that review's findings (`rulingsOn`,
   `src/program/review-since.ts:96`).
9. Refusals:
   - a bare id outside a correction: `WrongState`, as today, since it
     names no review;
   - a qualified id of the awaited review, when its findings were
     recorded: as the bare id is judged, with today's refusals;
   - any other qualified id, where the state allows the command, in this
     order, and the first that applies is the one refusal: its review's
     findings cannot be read; the ledger does not list it; it is overruled
     already (ruling 6);
   - a qualified id that the ledger does not list: a new refusal that
     names the review and the finding;
   - a qualified id of a review whose findings cannot be read: a new
     refusal with the ledger's reason, never "not recorded".

   `ReviewNotAwaited` has no case left and goes, with its tests changed as
   "Rules" says. This replaces dogfood-14's ruling 6 on qualified ids.
10. The rule stays pure. Program reads what the ledger lists for the named
    review, under the lock, and passes it to the rule as a fact, as
    `stoppedReview` is passed for `correct`. `next` judges its line with
    the same rule and a fact built the same way, so the two agree. The
    `overrule` line now depends on what the ledger reads. That is the one
    exception to dogfood-54's ruling 5; every other line, field and exit
    code stays independent of it.
11. The three findings carried from review `my67jci9-quvwyu`:
    - F1: in the text of `next`, the line of an earlier review's finding
      gets `unprintableMark` when `overrule` cannot take its id, as the
      awaited review's lines do.
    - F2: the property of dogfood-54's fact 7 tries every copy and every
      needed handoff as present, missing and changed on each history.
    - F3: `openSpanOf` finds the last opening first and builds that span
      alone, by the rules of `spanOf`.
12. `src/domain/log-format.ts` and `src/program/status.ts` are at the limit
    of 250 lines, and `src/features/next.ts` is at 244. Moving the format
    table's newest entries to a module of their own is allowed, as
    `log-format-finished.ts` was. Do not split the others here.
13. Documentation, in the same slice: the layer READMEs; `CHANGELOG.md`
    under "Unreleased", which says that the log format becomes 6 and what
    an older release does with such a log; `docs/how-it-works.md` where it
    states the overrule and the passing review; `docs/coordinating.md`,
    "Findings"; and `src/facade/README.md`, which describes the qualified
    id and the refusals.

No row of `2026-11-23-prior-art-lessons.md` applies: its one row on
findings is about which of them go to the fixer.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | after a correction that left F2 out, `overrule <op>:F2` is accepted and appends `RulingAdded` and `FindingOverruledElsewhere` in one batch; through the CLI it exits 0 and prints the event. `status`, `next --json`, `tl account`'s ledger and its justification line then read "overruled" with its note | today's `WrongState`; an event the ledger or the justification does not read; a batch appended and then a failure to print it |
| 2 | on two fresh logs at format 5, an overrule of the awaited review's finding by bare id, and one by qualified id, each append `FindingOverruled` and leave the log at 5 | the new event used for every overrule; one case that passes only because of the other |
| 3 | a finding of a superseded review, one of a stopped review and one of a usable review with no `FindingsRecorded`, whose handoff holds two json blocks, can each be overruled; the same blocks in an intact, unmarked, unusable review give no finding | a lookup in `FindingsRecorded` alone; one decoder for all the cases |
| 4 | for any history the commands can produce, two logs with the same `RulingAdded`s, one with an overrule elsewhere where the other has none, give the same verdict for every command but `overrule`, the same standing gate and the same scheduled review, at every later point and after a back-up | a rule that counts the new event |
| 5 | the findings of a gate review are overruled elsewhere, and a back-up makes it the awaited review: with every other close check passing, `close --finished` is refused, and only because that review does not pass. `overrule` then accepts each finding, the close is allowed, and the ledger and the justification show the later ruling and note | a review that passes on the new event; a finding stuck between the two refusals; the first note shown |
| 6 | outside a correction, a second overrule elsewhere of one finding is refused with `FindingOverruledAlready`, and so is one after a `FindingOverruled`; neither appends anything | two rulings for one finding |
| 7 | an unknown review, a task review, another session's review and a known review with an unknown id are refused as not listed; a review whose needed handoff is missing, changed, or holds a block that does not decode is refused with the ledger's reason. Each names the review and the finding, and nothing is appended. A review with recorded findings whose handoff is gone is still accepted | one refusal for all; "not recorded" for a review nobody could read; a handoff read where the record is enough |
| 8 | the first `FindingOverruledElsewhere` raises a log from each of 1 to 5 to 6. The version read while its rows are inserted is already 6, and a failure on the second row rolls back the version and both events. Every older event keeps the format it needs today | a version raised at open, left at 5, or stamped in a transaction of its own |
| 9 | the exact finding and verdict of `next`'s `overrule` line, each equal to what the command does: with a review awaited; with none, where an answered finding comes before an open one; and with only answered findings and unreadable reviews, which gives the placeholder and its refusal | two paths that agree on the wrong finding |
| 10 | with an earlier finding whose id holds a line break, and a later open one with a plain id, `next` prints the mark on the first one's line and offers the second on the `overrule` line | F1 of the carried findings; a search that stops at the first |
| 11 | the brief of a since-last review lists a ruling that overruled a finding of that review elsewhere among the rulings on its findings. A ruling on another review's finding with the same id is in the general list only | a ruling shown only in the general list; rulings matched by the short id |
| 12 | for any log, `openSpanOf` equals the last span of `spansOf` when that span is open, and is none otherwise; the run covers a log with no opening, one whose last session closed, one session id opened twice, and an opening with no close before it | a session opened again after a close, or one ended by the next opening, read wrongly |
| 13 | the property of dogfood-54's fact 7 meets, on each history, each copy and each needed handoff in all three conditions, and the test checks that it did, for each path | F2 of the carried findings; coverage counted over the whole run |
| 14 | a record that lists one id twice: one overrule gives both ledger entries "overruled" | one entry left open |
| 15 | with no session open, with an incomplete attempt, and under a held restore, a bare and a qualified id get the refusals the input domain gives, from `next` and from the command | a finding looked up where the state refuses; a hold that hides the other refusal |

Facts 4 and 12 are property tests on the generators of
`test/features/finding-ledger-history.ts` and
`test/features/session-line.test.ts`, extended with overrules elsewhere at
the points where the command would accept them, and, for fact 12, with
several sessions in one log. The fixed run of fact 4 must reach an
overrule elsewhere on a superseded review, one on an answered finding, and
one followed by a back-up to its review, and a point where counting the
event by mistake would change a verdict.

## Rules

- Do not loosen, delete or skip an existing test, except as follows.
  - The qualified-id cases of
    `test/features/command-overrule-qualified.test.ts` and
    `test/program/overrule-qualified.test.ts`, those that expect
    `ReviewNotAwaited` and those that expect `WrongState` or `RestoreHeld`
    beside either: each becomes the acceptance, or the refusal, that the
    input domain and ruling 9 give. The bare-id cases stay.
  - Tests of the log's known version. A list of known versions gains 6 and
    keeps 5, the current version becomes 6, a readable older 5 gets a case,
    and the first unknown version becomes 7. The format each older event
    needs does not change.
  - The property of dogfood-54's fact 7
    (`test/program/status-ledger-property.test.ts`) compares `next` without
    its `overrule` line, and asserts that line on its own. Everything else
    stays compared exactly.
  - The escaping test in `test/format/next-ledger.test.ts` that expects no
    mark (F1).
  - Tests that fix the finding or the placeholder on `next`'s `overrule`
    line, where ruling 2 changes it.

  The handoff lists every expected value changed, and why.
- House style (AGENTS.md): decision-core-architecture,
  readable-functional-code and effect-v4, module and declaration limits,
  80 columns, TSDoc on exports, no lint-disable comments.
- Run every shell command from the worktree root. Run the test files you
  change through `tl-test`, and give its result lines in the handoff.
- You cannot delete files. Create no scratch file in the repository. If
  Prettier's check fails and you cannot see why, say so in the handoff.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files
  pass through `tl-test`, or the handoff says which could not run there
  and why. The coordinator runs the full suite on GitHub CI (Linux) for
  each step's exact tree.
- The handoff lists every file changed and why, and maps each test fact
  to its test.
- Before the gate review, the coordinator runs the final tree on copies of
  tarlatan's state directory, never on the directory itself, and records:
  - on the 72 log cuts of dogfood-54's comparison, against this session's
    base commit, which has dogfood-54's ledger: `status` is equal, and
    `next --json` is equal but for the `overrule` line, whose finding and
    verdict are what ruling 2 gives;
  - on a copy cut before dogfood-54's close, `overrule
    my65rq5m-kr97d1:F2` is accepted, the ledger then reads "overruled",
    and the log is at format 6;
  - the newest release refuses that copy with `StoreVersionNewer`, for
    `status`, `next` and `ruling add`, and leaves its bytes unchanged;
  - the time `openSpanOf` takes on tarlatan's log and on ten times that
    log, beside the 21 ms and 223 ms measured before.

## Scope

Not in this slice:

- `tl change --settles` and `FindingSettled`, the next slice. Its task
  will say when a change is still in the tree after a back-up, which
  review saw it, and whether the review's brief shows the settlement.
- The close rules, blocking and carried findings (41b, Q2).
- An overrule in a closed session.

Until this slice's release, development builds run only against scratch
state directories once it has landed.

## What each side provides

The implementer reads `AGENTS.md` and the three house-style skills under
`.claude/skills/` (Codex reaches them through `.agents/skills`), and edits
none of them. The coordinator provides `tl-test`, and runs any of `bun run
check`, `bun run docs` and the suite that the sandbox refuses.

## Task review

Codex task review `my6ghwse-u5povc` (2026-12-27), eight findings. The
coordinator checked each against the code and accepted all eight.

- F1 (major): fact 4 could not hold, since the ruling beside the new event
  is a ruling like any other. Ruling 5 and fact 4 hold the rulings fixed
  and vary the event alone.
- F2 (major): what a bare id means for an old review, and what a held
  restore adds. The input domain keeps today's behavior in both, ruling 9
  gives the order of the refusals, "Rules" covers the `WrongState` cases,
  and fact 15 tests them.
- F3 (major): dogfood-54's property compares the `overrule` line, which now
  depends on the ledger. Ruling 10 and "Rules".
- F4 (major): the version tests must gain 6 and keep 5. "Rules".
- F5 (major): the command printed one event type only. Ruling 8 and fact 1.
- F6 (minor): which review the `overrule` line starts from, and the base of
  the comparison. Ruling 2, "Rules" and "Done when".
- F7 (minor): weak facts. Facts 1, 3, 5, 7, 9, 11 and 14.
- F8 (minor): the raise in one transaction, and coverage. Facts 8, 12 and
  13.

### Session record (my6gy9q5-z6waa1, 2026-12-27)

The default schedule: Claude implemented and corrected; Codex
(`gpt-6.2-sol`) reviewed first and at the gate, and Claude reviewed after
each correction. Opened on `44cb7e0` with task ruling T1. Claude cost
$47.56 (implement $34.83, corrections $6.04 and $5.27, reviews $0.62 and
$0.79); Codex used its plan.

Full checks ran on GitHub CI (Linux), each on the step's exact tree on a
throwaway `ci/` branch, and were recorded with `tl check waive`. The full
suite did not run on macOS.

- Implement (Claude, `my6gz86b-g9nzlj`), tree `761c2820`. CI failed (run
  52197499422) on two tests whose expectations the slice made stale:
  `holds-property.test.ts` did not classify the new event, and
  `await-production.test.ts` expected 6 to be the first unknown format.
- Review 1 (Codex, whole, `my6kbe5p-e48kp6`): three majors, six minors,
  all accepted. F1 and F2: the two failed tests. F3: the test of fact 4
  checked only the commands `next` lists, with ruling ids no command
  would give. F4: `rulingsOn` read overrules from every span of a session
  id. F5 to F8: tests that check less than facts 5, 11, 7 and 9 require.
  F9: the Runtime README named 5 as the newest format.
- Correct 1 (Claude, `my6kfm04-3vf03j`): all nine. Tree `7366766a`. CI
  passed (run 52200627928).
- Review 2 (Claude, since the last review, `my6l7ufg-niglp3`): no
  findings.
- Review 3 (Codex, whole, gate, `my6l8y1u-5lgh21`): one major, three
  minors, all accepted. F1: the generator for fact 4 put an overrule
  inside another command's batch. F2 and F3: cases missing from facts 4
  and 3. F4: READMEs that said no command rule reads the ledger.
- Correct 2 (Claude, `my6lclcg-tbnlic`): all four. Tree `bb673aff`.
  CI passed (run 52205139201).
- Review 4 (Claude, since the last review, `my6mjs2a-ft5lqp`): one minor,
  overruled and deferred. The raw log shows that the reviewer was shown
  about 8 percent of the new lines of
  `test/features/overrule-elsewhere-checks.ts`. The coordinator asked the
  gate reviewer, in ruling R13, to read that file in full, and the gate's
  raw log shows all 85 of those lines.
- Review 5 (Codex, whole, gate, `my6mm57i-qdhfyb`): four minors, overruled
  and deferred under the owner's standing rule of 2026-12-13. The entry of
  Q1 in `docs/backlog.md` lists all five deferred findings.
- Closed finished with the owner's OK: two corrections, no grants.

The comparisons of "Done when" ran on copies of the state directory after
each editing step, and all pass on the final tree:

- on 73 log cuts (dogfood-54's 72 and its own session), `status` equals
  the base's, and `next --json` differs only in the `overrule` line, which
  is what ruling 2 requires. On correction 1's tree, `status` first differed
  on two cuts: a later process had taken the id of a launch that had
  ended. The coordinator changed the comparison to treat a reused
  id as "nothing listed", and all 73 cuts then passed;
- on the copy cut before dogfood-54's close, `overrule
  my65rq5m-kr97d1:F2` is accepted, the ledger reads "overruled", and the
  log is at format 6;
- v0.3.17 refuses that copy with `StoreVersionNewer` for `status`, `next`
  and `ruling add`, and leaves its bytes unchanged;
- `openSpanOf` takes 0.15 ms on tarlatan's log (9,522 events) and 0.07 ms
  on ten times that log.

The slice landed after release 0.3.18, as ruling 3 says. The landed tree
is the reviewed tree with that release's own changes added. In
`CHANGELOG.md` the slice's entries are under "Unreleased", without the two
sentences that placed them before 0.3.18, and a later commit reworded
them.
The account is `2026-12-27-dogfood-55-account.md`; it is complete, exit 0,
and lists `CHANGELOG.md` as the one file whose landed content differs
from the session's final tree.
