# dogfood-55: `tl overrule` takes any finding of the session

Status: draft, 2026-12-27. The owner approved rulings 1 to 3 and a Codex
review of this task. He has not yet approved the task or its run.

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

- The open session, in any state in which `ruling add` runs today: no
  incomplete attempt and no held restore. In every other state the refusal
  is `ruling add`'s.
- A finding is known when the ledger lists it: a finding of any review of
  the session that left a report, on any line, by the four cases of
  dogfood-53's "Input domain". Its handoff is read when the ledger would
  read it, with the same reader. Task-review findings, and findings of
  another session, are not known.
- "The awaited review" means what it means to `overrule` today: a review
  that asked for changes awaits its handoff (`awaitsCorrection`). A review
  its reviewer stopped is not one, though `correct` may follow it.
- A record that lists one id twice has two entries. One overrule covers
  both, since it names an id.
- A log at format 1 to 5 is read and written as today until the first
  `FindingOverruledElsewhere`, which raises it to 6 in its own append.

## Rulings

Rulings 1 to 3 are the owner's (2026-12-27). The others are the
coordinator's. All are settled.

1. (Owner.) The rest of 41a is two sessions, not one.
   This one adds the overrule. The next adds the settlement, which needs
   rules this one does not: which change a tree still holds after a
   back-up, and which review saw it.
2. (Owner.) `next` keeps its one `overrule` line. With
   a review awaited, the line names the finding it names today. With none,
   it names the first finding of the ledger that is open or superseded and
   whose id may be offered as an argument, or the placeholder when there
   is none. Dogfood-54's ruling 3 left it to this slice to show the
   command; one line for each finding would make the text long.
3. (Owner.) Release 0.3.18, with dogfood-54, before
   this slice lands. After it lands, `main` holds format 6, and the next
   release has to be 0.4.0. Tarlatan's own sessions then run from the
   newest release worktree until 0.4.0 (owner, 2026-12-25), so without
   0.3.18 they lose what dogfood-54 added.
4. (Design 41a, "Overrule, of any finding".) The new event is
   `FindingOverruledElsewhere`, with the same fields as `FindingOverruled`.
   It needs format 6. A release that knows only format 5 refuses such a
   log with `StoreVersionNewer`, and does not misread it. No existing event
   gains a field.
5. An overrule elsewhere changes no command rule. `reviewPasses`,
   `standingGateOf`, the re-review after an overrule, the schedule and the
   close rules read `FindingOverruled` alone, as today.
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
   lists it. The brief of a review since the last one also shows it among
   the rulings on that review's findings (`rulingsOn`,
   `src/program/review-since.ts:96`).
9. Refusals:
   - a bare id outside a correction: `WrongState`, as today, since it
     names no review;
   - a qualified id that the ledger does not list: a new refusal that
     names the review and the finding;
   - a qualified id of a review whose findings cannot be read: a new
     refusal with the ledger's reason, never "not recorded".

   `ReviewNotAwaited` has no case left and goes, with its tests changed as
   "Rules" says.
10. The rule stays pure. Program reads what the ledger lists for the named
    review, under the lock, and passes it to the rule as a fact, as
    `stoppedReview` is passed for `correct`. `next` judges its line with
    the same rule and a fact built the same way, so the two agree.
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
| 1 | after a correction that left F2 out, `overrule <op>:F2` is accepted, appends `RulingAdded` and `FindingOverruledElsewhere` in one batch, and `status`, `next` and `tl account` read "overruled" with its note | today's `WrongState`; an event the ledger does not read |
| 2 | an overrule of the awaited review's finding appends `FindingOverruled`, by bare and by qualified id, and leaves a log at format 5 at 5 | the new event used for every overrule |
| 3 | a finding of a superseded review, one of a stopped review and one of a usable review with no `FindingsRecorded` can each be overruled | a lookup in `FindingsRecorded` alone |
| 4 | for any history the commands can produce, adding overrules elsewhere changes no verdict of any other command, no standing gate and no scheduled review | a rule that counts the new event |
| 5 | after every finding of a review is overruled elsewhere and a back-up makes it the awaited review, `close --finished` is refused; `overrule` then accepts each finding, and the close rule passes | a review that passes on the new event; a finding stuck between the two refusals |
| 6 | a second overrule elsewhere of one finding is refused, and so is one after a `FindingOverruled` | two rulings for one finding |
| 7 | an unknown review, a task review, another session's review, a known review with an unknown id, and a review whose handoff is missing or changed are each refused as ruling 9 says, and nothing is appended | one refusal for all; "not recorded" for a review nobody could read |
| 8 | the first `FindingOverruledElsewhere` raises a log from each of 1 to 5 to 6 in its own append; no other event does | a version raised at open, or left at 5 |
| 9 | the verdict of `next`'s `overrule` line equals what the command does, with a review awaited, with none, with only overruled findings, and with an unreadable review | a line judged by another rule |
| 10 | with an earlier finding whose id holds a line break, `next` prints the mark on its line and never offers it on the `overrule` line | F1 of the carried findings |
| 11 | the brief of a since-last review lists, among the rulings on that review's findings, one overruled elsewhere | a ruling shown only in the general list |
| 12 | for any log, `openSpanOf` equals the last span of `spansOf` when that span is open, and is none otherwise | a session opened again after a close, or one ended by the next opening, read wrongly |
| 13 | the property of dogfood-54's fact 7 meets, on one history, each copy and each needed handoff in all three conditions | F2 of the carried findings: at most one of missing or changed |

Facts 4 and 12 are property tests on the generators of
`test/features/finding-ledger-history.ts` and
`test/features/session-line.test.ts`. The fixed run of fact 4 must reach
an overrule elsewhere on a superseded review, one on an answered finding,
and one followed by a back-up to its review.

## Rules

- Do not loosen, delete or skip an existing test, except as follows.
  - Tests that expect `ReviewNotAwaited`:
    `test/features/command-overrule-qualified.test.ts` and
    `test/program/overrule-qualified.test.ts`. Each such case becomes the
    acceptance, or the new refusal, that ruling 9 gives.
  - Tests that name the log's known version, 5, or its first unknown one,
    6: each literal moves up by one, and nothing else in them changes.
    `StoreVersionNewer` is still tested with the first unknown version.
  - The escaping test in `test/format/next-ledger.test.ts` that expects no
    mark (F1).
  - Tests that fix `next`'s placeholder where ruling 2 now names a
    finding.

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
  - on the 72 log cuts of dogfood-54's comparison, `status` equals the
    base's, and `next --json` equals it but for the `overrule` line that
    ruling 2 changes;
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
