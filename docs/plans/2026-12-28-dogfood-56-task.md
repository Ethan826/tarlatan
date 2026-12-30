# dogfood-56: `tl change --settles` records a hand edit as a finding's fix

Status: draft, 2026-12-28. The Codex task review has not run, and the owner
has not approved the session.

This is the last slice of dogfood-41a, the finding ledger
(`2026-12-13-dogfood-41a-design.md`, "Settlement", with the owner's
answers A1 to A3 in `2026-12-25-dogfood-41-decisions.md`), and the rest of
Q1 in `docs/backlog.md`. It adds the event `FindingSettled` to log format
6, which no release has shipped, and fixes the five minor findings deferred
from dogfood-55.

## The problem, at commit 2c4dea4

- When a logged change fixes a finding, tarlatan cannot record the fix. The
  ledger gives every finding one of six dispositions
  (`src/domain/account-ledger.ts`, `FindingDisposition`), and none of them
  means "fixed by a change".
- When a review ends in `ChangesRequested`, `review` may run again only
  after a correction, or after the coordinator overrules one of the
  review's findings (`awaitsReReview`,
  `src/features/session-phases.ts:164`). A coordinator who fixes the finding
  by hand therefore has to overrule it to get the fix reviewed.
- Tarlatan's own log has examples of both problems. It has 33 logged
  changes, in 17 sessions, and at least four of them fixed findings:
  - `mxdl9rr2-szlve3` fixed `mxdkw7em-oupfjj:F1` and `F2`,
    `mxfcg1wq-8hdjv8` fixed `mxfcf5zm-85kj2t:F1`, and `mxnuz4pn-ky3s6t`
    fixed `mxntx0lw-xo0z31:F1`. The coordinator then overruled all four
    findings, and a review followed each time. The note on the last overrule
    says in part: "Recorded as an overrule only because no other way to
    mark a finding fixed by a change exists".
  - `my67a929-87fu0` deleted the files that `my65rq5m-kr97d1:F2` was about,
    after a correction that left F2 out. A review followed. The ledger still
    listed F2 as "open" when that session closed.

## The task

`tl change` gains two options:

```sh
tl change --by <who> --note <reason> \
  [--settles <reviewOpId>:<findingId>]... [--evidence <text>]
```

The command logs the change as today, and records a *settlement* for each
finding given: a statement that this change fixes that finding. Once a
usable review has seen the current tree with the change in it, the ledger
lists the finding as "settled", under the conditions of ruling 10. Until
then the finding has the disposition it would have without the settlement,
and tarlatan prints beside that disposition that the settlement awaits a
review.

## Terms

- The *change list* of a tree, at a point in the log, is the list of logged
  changes that the tree includes. Ruling 8 says how to compute it. A later
  change can add itself to the list of a tree the session had before.
- The *current change list* of a session is the list that ruling 8 gives
  after the last event of its log, so a closed session has one too. It is
  not the same as `session.currentTree`, which is none after an unusable
  attempt: such an attempt leaves the current change list as it was.
- A review *covers* a change when all of these are true:
  - the review is usable and on the current line;
  - the change was in the current change list when the review was launched;
  - the tree the review was handed is the current tree;
  - no implementation or correction is running or was interrupted, the last
    attempt on the current line is not an implementation or correction that
    ended unusable, and no restore is pending. In those cases the worktree
    may differ from the current tree.

  Here the *current tree* is the one that `currentTreeStep`
  (`src/features/session-current-tree.ts`) tracks. Unlike
  `session.currentTree`, it is still known after an unusable review.
- A settlement is in one of three states:
  - *in force*: its change is in the current change list, a review covers
    the change, and the current tree is not the tree that was handed to the
    review that raised the finding;
  - *awaiting*: its change is in the current change list, and the settlement
    is not in force;
  - *lapsed*: its change is not in the current change list.

  So a later edit that makes a new tree puts a settlement that was in force
  back to awaiting, until a review sees that tree. An edit that returns to a
  tree which a covering review was handed puts the settlement in force again
  at once, while that review is on the current line.

## Input domain

- `change --settles` runs in the states in which `change` runs today: an
  open session with no attempt, or with a usable attempt awaiting its
  handoff, where the current tree is known and no restore is pending
  (`hasCurrentTree`, `heldFor`).
- A finding can be settled when all four of these are true:
  - the open session's ledger lists it, by the lookup that `overrule` uses
    for an overrule elsewhere (`reviewLedger`, `elsewhereRefusals`);
  - it is not overruled;
  - it names a file;
  - the ledger lists its id once. No record in tarlatan's log repeats an id.
- A finding that already has a settlement can get another one, whatever the
  state of the earlier settlement. The coordinator may need a second change
  to finish the fix.
- Every id is qualified. A bare id is always a usage error, also while a
  review awaits its correction.
- The path that a finding names is its recorded `file` with a trailing
  `:<digits>` removed (`namedPath`). The path may be a directory
  (`namesPath`). Do no other normalization. Of the 852 findings recorded in
  tarlatan's log, 9 have no `file`, and every other `file` is one path with
  or without a trailing `:<digits>`.
- `change --settles` runs on a log at any format from 1 to 6. The
  transaction that appends the first `FindingSettled` also raises the log
  to 6, whatever its format was. A `change` without `--settles` raises a log
  below 5 to 5, as today.

## Rulings

The coordinator proposed ruling 1, and the owner agreed on 2026-12-28.
Rulings 2 to 4 restate the owner's decisions of 2026-12-25. The coordinator
made the others. The implementer treats every ruling as final. The task
reviewer may question the coordinator's.

1. (Owner.) After a review has ended in `ChangesRequested`, and before its
   correction, the `review` command may also run if at least one of that
   review's recorded findings has an awaiting settlement. Today the command
   may run there if at least one of those findings is overruled
   (`awaitsReReview`). Change only that condition. Leave the schedule
   (`nextReview`, `src/features/next-review.ts`) as it is: a settlement never
   makes a review pass, so the scheduled review is the between review, on
   the between scope. When some findings are settled and others are overruled,
   the scheduled review is the one the overrules alone give today. No other
   command becomes allowed or refused because of a settlement, and a
   settlement never allows `close --finished`. The 41a design says that 41a
   leaves every admission rule as it was; this ruling is the one exception.
   Without it, the coordinator would still have had to overrule the four
   findings above to get the first three changes reviewed.
2. (A1.) No command settles a finding by a correction.
3. (A2.) At least one of the change's `paths` must be the file that the
   finding names, or be under the directory that it names. Test this with
   `namesPath`. Every status in
   `PathChangeStatus` counts, a deletion and a change of mode included.
4. (A3.) The coordinator may settle a finding. `--by` then records
   `coordinator`, as it does for any change.
5. The event is `FindingSettled`, with the fields `sessionId`,
   `reviewOpId`, `findingId`, `changeOpId`, `evidence`, and `summary`, and no
   others. `evidence` follows the rules of `ChangeNote`. `summary` is a copy
   of the finding's summary, so that tarlatan can quote it in a brief without
   reading a handoff. The design also lists the actor. Take it from the `by`
   of the `ChangeRecorded` with the same `changeOpId`.
6. One change may settle several findings, since a change can be logged only
   once. `--settles` repeats, as it does for `task ruling add`, and one
   `--evidence` applies to every finding given. The batch is `SnapshotKept`,
   `ChangeRecorded`, then one `FindingSettled` for each finding in the order
   given. These are usage errors: `--settles` without `--evidence`,
   `--evidence` without `--settles`, a bare or malformed id, and one id
   given twice.
7. When any finding is refused, the whole command is refused, and the log,
   the refs, and the state directory stay as they were. The checks run in
   these four steps, and the first step that gives a refusal ends the
   command. Steps 1 and 3 may give several refusals together, as today.
   Steps 2 and 4 give one: the first refusal of the first finding refused.
   1. the checks `change` makes today on the log;
   2. for each finding, in the order given, the refusals of an overrule
      elsewhere (`FindingsUnreadable`, `FindingNotListed`,
      `FindingOverruledAlready`), then a new refusal for a finding that
      names no file, and another for an id that the ledger lists more than
      once, since the two findings may differ in file and summary. The
      coordinator can still overrule such a finding. Tarlatan reads the
      ledger under the lock for these refusals;
   3. the checks `change` makes today after those on the log, up to and
      including the check that something changed;
   4. for each finding, in the order given, two more new refusals. The first
      is for a finding for which ruling 3 does not hold; it gives the finding
      and the path that the finding names. The second is for a change whose
      `to` is the tree handed to the review that raised the finding, since
      that is the tree with the defect. When the log does not have that
      review's tree, skip the second.
8. The coordinator invented this procedure; "Ruling 8: claims and limits"
   below says what was checked. Compute change lists from the log alone, by
   one principle: when the session returns to a tree it had before, the
   tree has the list it last had. Use only the events of the session's own
   span (`ownSpan`). Keep the last list of every tree that has been current
   in the session, on any line. `currentTreeStep` already says when the
   current tree moves, and to which tree; build on it, so that an event the
   line does not accept leaves every list as it was.
   - When the session opens, the list of the opening tree is empty. That
     tree is in `SnapshotKept(KeptAtOpen)`.
   - When a change is logged, take the last list of its `to`, if that tree
     has one; otherwise take the current change list. Append the change. The
     result is now the list of `to`.
   - When an implementation or a correction ends usable, its end tree is
     current. If that tree has a list, use it; otherwise the current change
     list is now the list of the end tree. The tree is in
     `SnapshotKept(KeptAtEnd)`, which comes after `Finished` in the same
     batch, so resolve it later, as `FromEnd` is resolved.
   - When a back-up or a retry completes, the current tree is the one in the
     held `BackUpRequested` or `RetryRequested`. Use its last list. If it has
     none, the list is empty: never use the current change list here.
     A back-up to a parent of the line's last attempt often restores the
     tree that attempt started on (`backUpKept`,
     `src/features/kept-trees.ts:88`), and so keeps a change logged before
     that attempt.
   - When an attempt starts, when a review ends, or when any attempt ends
     unusable, the current change list stays as it is. A
     `SnapshotKept(KeptAtEnd)` of such an attempt does not make its
     tree current.
   - When the current tree is unknown (`FromUnknown`, or an opening or end
     tree that was not kept), the current change list is empty.

   For example, change C1 turns tree A into B, C2 turns B back into A, and
   C3 turns A into B again. The lists are then [C1], [C2], and [C1, C3].

   So a change leaves the list only when the session goes to a tree whose last
   list does not have it: a tree from before the change, or one first made
   on a branch without the change. An edit that undoes part of the change,
   or that undoes all of it and also edits something else, makes a new
   tree, and the change stays in the list. The settlement is then awaiting,
   and the next reviewer judges the new tree.
9. A review can cover a change whatever the review's scope, and also when it
   ended in `ChangesRequested`. Where
   tarlatan cites one review, it cites the first such review on the line.
10. The ledger gains the disposition `LedgerSettled`, after
    `LedgerOverruled` and before `LedgerAnsweredReviewed` in the order of
    precedence. A finding has this disposition when at least one of its
    settlements is in force and no overrule applies. The entry gives the
    change, who logged it, the evidence and the review cited. If several
    settlements are in force, the entry gives the last in the log.
11. `LedgerFinding` gains an optional field, `awaitingSettlement`, for the
    finding's last awaiting settlement. The key is absent from the JSON
    when the finding has no such settlement, and when the finding is
    overruled. A finding can be "settled" by one change and have a later
    settlement awaiting; the entry then has both. For example, C1 settles
    the finding on tree B, a review covers it, a change makes D, and C2
    returns to B and settles the same finding. The ledger does not list
    lapsed settlements.
12. Tarlatan prints `LedgerSettled` as "settled". Where the text
    of `tl next`, or the section "Findings" of `tl account`, gives a finding's
    disposition, it adds "; settlement by change <opId> awaits a review"
    when the entry has an awaiting settlement. In the count of
    dispositions, "settled" comes right after "overruled", and is printed
    when it is zero, as the others are. `stillNeeded` is false for
    `LedgerSettled`. The text of `tl next` lists a finding of an earlier
    review when `stillNeeded` is true, as today, and also when the finding
    has an awaiting settlement. It only counts every other settled finding.
13. In `tl account`, the justification line of a finding that has any
    `FindingSettled` lists every settlement of the finding, in log order,
    each with the id of the change and the state of the settlement. It does
    so for an answered finding, for one the correction left out, and for an
    overruled one, after the words the line has today. The words "no
    settlement recorded" are printed where they are today, but only for a
    finding with no `FindingSettled`. Today a finding that no correction's
    copy shows gets a line of its own only when a change's note names it
    (`src/features/account-named-findings.ts`). It now also gets one when
    it has a `FindingSettled`, if the ledger can read the finding. If the
    ledger cannot read it, only the change's row shows the settlement, from
    the event. A change's own row lists every finding that the change was
    logged as settling, with the evidence, whatever the settlement's state,
    and even when the change's note does not mention the finding.
14. Leave `changesHeldBy` (`src/features/changes-in-tree.ts`) and the
    remarks built on it as they are. It answers a narrower question: which
    changes lie on a chain of logged changes since the last review. Do not
    use it to choose which settlements to list. A review's or a
    correction's brief shows logged changes in two sections
    (`src/format/brief-changes.ts` and `src/format/brief-earlier.ts`). In
    both, list settlements under the header of their change: each finding's
    qualified id, its quoted summary, and the quoted evidence. List a
    settlement only when its change is in the change list of the tree that
    the brief is about, and its finding is not overruled. In a review's
    brief, also ask the reviewer to check that the change fixes those
    findings, and to raise a finding if it does not. The listed settlements
    and that request count toward the brief's limit. When a brief is too
    long, tarlatan shortens patches to pointers, as today, and never
    shortens the settlements; if the brief is still too long, the launch is
    refused with `BriefTooLarge`, as today. A change with no settlement to
    list is printed exactly as today.
15. `tl change` prints the ids it settled under a new key, `settled`, which
    is absent when there are none. In `tl next`, the `change` line stays as
    it is. The `overrule` line follows dogfood-55's ruling 2 unchanged. So
    with no review awaited, it no longer offers a settled finding, since
    that finding is neither open nor superseded.
16. This slice also fixes the five deferred findings listed under Q1 in
    `docs/backlog.md`: `my6mjs2a-ft5lqp:F1` and `my6mm57i-qdhfyb:F1` to
    `F4`.
17. `src/domain/session-state.ts` and `src/facade/cli-commands.ts` are at
    the limit of 250 lines. The implementer may move a coherent part of
    either to its own module, and may put ruling 8 in a new module.
18. Update these documents in the same slice: the README of every layer
    under `src/` that the slice changes; `CHANGELOG.md` under "Unreleased",
    where the entry on format 6 gains the event; `docs/how-it-works.md`;
    `docs/coordinating.md`, "Findings" and "Edits between steps"; and the
    root `README.md`, where it says when a review follows a review. For the
    deferred finding `my6mm57i-qdhfyb:F4`, keep dogfood-55's exception: after
    a back-up makes a finding's review the awaited one, a finding overruled
    elsewhere may be overruled again.

### Ruling 8: claims and limits

On 2026-12-28 the coordinator checked ruling 8 by brute force, and an
independent reviewer tried to break it. The reviewer found that a settlement
could be in force when no review had seen the fix, and the definition of
"covers", step 4 of ruling 7, and the empty list in ruling 8 come from those
findings. The scripts, their grammars, and their output are in
`~/Desktop/tarlatan-runs/dogfood-56/ruling-8`.

| Claim | Checked by |
|---|---|
| A change is not in the list of a tree that was current before the change was logged, unless the change ended on that tree | the models; fact 8 |
| A change is in the list right after it is logged, and is never in it twice | the models; fact 8 |
| When a settlement is in force, a usable review on the current line, launched after the change, was handed exactly the current tree | `run3.py`, `run4.py`; fact 8 |
| A settlement is never in force on the tree that was handed to the review that raised its finding, when the log has that tree | the definition of "in force"; `run3.py`, `run4.py`; fact 8 |

| Limit | Why it is accepted |
|---|---|
| A change can be in the list although a later edit undid it. If a review then sees that tree, the settlement is in force | the brief asks that reviewer to check the fix, and to raise a finding if it is gone. An "answered, reviewed" finding has the same limit today |
| A tree can include a fix that its list leaves out, for example when an earlier edit had already made that exact tree. No settlement can then be logged, since `change` refuses with `NothingChanged` | the finding stays as it was, and the coordinator has to overrule it, as today. This should be rare |
| Releases before 0.3.0 let a session start a review on an edit that nobody logged. A list can then be wrong in a session opened under one of them, but the third and fourth claims still hold | such a session would have to be open still when 0.4.0 is installed |
| `changesHeldBy` can say that a tree holds a change which ruling 8 leaves out, when a chain of changes goes through an earlier tree | the brief then lists no settlement for that change, which is the safe side |

No row of `2026-11-23-prior-art-lessons.md` applies: its one row on
findings is about which of them go to the fixer.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | through the CLI, a `tl change` that settles two findings exits 0, prints both ids in the order given, and appends four events in the order of ruling 6 in one transaction, which also raises the log from 3 to 6 and, on another log, from 5 to 6 | one event for both findings; a second append; the version raised in a separate transaction; a version left at 6 after the third insert fails |
| 2 | a change without `--settles` appends what it does today, prints no `settled` key, raises a log at 3 to 5, and leaves a log at 5 or 6 as it is | every change raising the log to 6 |
| 3 | each refusal of ruling 7's steps 2 and 4 has its own test. A change that restores the tree the finding was raised against is refused, and is accepted when the log does not have that tree. When two steps, or two checks of one step, would each refuse, the test expects the one that ruling 7 puts first. Each usage error of ruling 6 has a test, including empty evidence, and an id with an empty finding part. When one finding of two is refused, nothing is appended, and no ref or patch file is left | two checks made in the wrong order; the path checked after the patch is published; the other finding recorded alone |
| 4 | the command accepts a finding whose `file` is a changed file, that file with a line number, a directory above it, a deleted file, or a file whose mode alone changed. `src/a.ts` does not match `src/a.tsx` | a match by plain prefix |
| 5 | in the JSON of `status` and `next`, and in `tl account`, the finding is "open" with an awaiting settlement, then "settled" after a usable review. The text of `next` prints the finding with the awaiting settlement, and after the review only counts it. After an unusable review, and while a review runs, a settlement keeps the state it had. While a correction runs, and after an unusable one, no settlement is in force | "settled" with no review; an unusable review counted; a settlement that lapses because `session.currentTree` is none |
| 6 | after a back-up to a point before the change, the settlement has lapsed. When the change was logged, then an attempt ran, and then a back-up went to that attempt's parent, the change is still in the tree; the settlement is awaiting, since no review covers the change. After a back-up that restores the tree a covering review was handed, the settlement is in force. After a back-up to a tree that has no list, the list is empty; the fixture is a log from before 0.3.0, whose review was handed an edit that nobody logged | a list computed from the target's position on the line alone; the current change list used for a tree with no list |
| 7 | a settlement in force lapses when a later change or a correction returns the worktree to a tree from before the settling change. One case returns to the settling change's `from`, and another to an earlier tree that is no logged change's `from`. When a later change or a correction makes a new tree, the settlement is awaiting until a usable review sees that tree. This sequence has its own test: a review raises the finding on A, a settling change makes B, a change that removes the fix makes D, a usable review runs on D, and a change makes B again. The settlement is awaiting. In another test, a covering review saw B, a change makes D, and a change makes B again; the settlement is in force again at once. On that old log, a settling change and then an ordinary change back to the raised tree, with a usable review there, leave the settlement awaiting | a review of D that settles the finding on B; a return noticed only at a change's `from` |
| 8 | for any history the commands can produce, the change lists equal the lists that the generator records while it builds the history (see below the table). All four claims of "Ruling 8: claims and limits" hold. The histories include retries, a restore still pending, and unusable attempts. Fixed cases cover an interrupted editor, two sessions in one log, two covering reviews (the first is cited), and a covering `since-last` review that ended in `ChangesRequested` | a rule that is right only without retries, back-ups, or undoing; a settlement in force on a tree that no review saw |
| 9 | a review with two findings, one of them with an awaiting settlement and the other open: `review` is allowed. Both `next` and the launch choose the between review on the between scope. `close --finished` is refused. The policy of the test has different clients for the between review and the gate. The same holds when both findings have one, and when one is settled and the other overruled. When a change undoes the settling change, `review` is refused again | a rule that asks for every finding to be settled; a review that passes because of a settlement; a change with no settlement that allows `review` |
| 10 | take any history, and the same history without its `FindingSettled` events, and judge the same command with the same arguments in both. Compare what the command rules decide, given the same observations. In the state of ruling 1, `review` may be allowed in one and refused in the other. Everywhere else the refusals are equal, and the scheduled review is equal everywhere. `BriefTooLarge` is outside this fact, since the brief is built after the rules; fact 12 covers it. A separate test covers `next`'s `overrule` line, which may offer another finding, and so may be refused, by ruling 15 | a close, gate, or schedule rule that reads the event |
| 11 | a finding settled and then overruled is "overruled", with no awaiting settlement shown. An answered finding whose settlement is in force is "settled", and has its "answered" disposition again when the settlement is awaiting or lapsed. For a finding with one settlement in force and a later one awaiting, the entry has both. With two in force, the entry has the last: its change, who logged it, the evidence, and the review cited. The key `awaitingSettlement` is absent after an overrule, and when only lapsed settlements are left | a wrong order of precedence; one of the two hidden |
| 12 | the brief of the first review after the change has the finding, its summary, and the evidence. For the "earlier" section: a change settles a finding, a review stops early with findings, a usable correction follows, and the next review's brief has the change in that section, with the same text. A review's brief has the request to check the fix. When patches are shortened to pointers, every settlement is still whole. When the settlements alone are too long, the launch is refused with `BriefTooLarge` and nothing is published. A correction's brief has the same text. A lapsed settlement, and one whose finding is overruled, are in no brief, even when `changesHeldBy` says that the tree holds the change | settlements shown in one section only; a reviewer asked to check a change that the tree does not include |
| 13 | for a log with no `FindingSettled`, the briefs and the output of `status`, `next --json` and `tl account --json` equal output saved from the base commit. One of the logs is at format 6, with an elsewhere overrule | a key or a line added for every finding |
| 14 | a justification line lists two settlements of one finding with their states, and the tests cover all three states. The row of a change lists the findings that the change settles, although the change's note mentions none. A finding with a settlement, no correction copy, and no mention in a note gets a line of its own; when its handoff is unreadable, only the change's row shows the settlement | "no settlement recorded" beside a settlement; only the last settlement listed |
| 15 | the cases that the deferred findings say are missing | as Q1 describes them |

For fact 8, the generator builds each history as a sequence of file
contents, and records the expected list for each point without reading the
log. It keeps the content of the worktree apart from the content of the
current tree. A point is recorded only when the current tree moves, so the
content of a running or unusable edit never becomes one. New content gets
the previous point's list, with the change appended when the edit is a
logged change. To undo, the generator picks an earlier point and uses its
content again. The expected list is then the one recorded at the latest
point with that content, with the change appended when the undoing edit is
a logged change. After a back-up or a retry, the expected list is the one
recorded at the latest point with the restored content. The test judges the
four claims from the generated contents and events, without calling the
code that computes lists or states.

Facts 8 and 10 are property tests. Build them on the generators of dogfood-55
(`test/features/overrule-elsewhere-history.ts`), extended with settling
changes wherever the command accepts them. Besides random histories,
each test has a fixed list of histories that includes every case of facts 6 and
7.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test, with three exceptions:
  tests that list every event or the events of format 6; tests that expect
  the exact text of the count of dispositions (ruling 12); and tests that
  expect the exact text of a document that ruling 18 tells you to update.
  In the handoff, list every expected value you changed, and why.
- House style (AGENTS.md): decision-core-architecture,
  readable-functional-code, and effect-v4, the module and declaration
  limits, 80 columns, TSDoc on exports, no lint-disable comments.
- Run every shell command from the worktree root. Run the test files you
  change through `tl-test`, and give its result lines in the handoff.
- You cannot delete files. Create no scratch file in the repository.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, `docs/backlog.md`,
  or anything under `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files pass
  through `tl-test`. If the sandbox refuses any of these commands, the
  handoff says which and why.
- After the implementation and after each correction, the coordinator runs
  the full suite on GitHub CI (Linux) for that exact tree.
- The handoff lists every file changed and why, and says which test shows
  each fact.
- Before the gate review, the coordinator runs the final tree on copies of
  tarlatan's state directory, never on the directory itself, and records
  three results:
  - Cut the log just before each past session closed, as dogfood-55's
    comparison did
    (`~/Desktop/tarlatan-runs/dogfood-55/cuts`). On each such log, `status`
    and `next --json` equal those of this session's base commit.
  - On a copy of the log cut before `my67a929-87fu0`, the same deletion
    logged with `--settles my65rq5m-kr97d1:F2` gives an awaiting
    settlement.
  - v0.3.18 refuses that copy with `StoreVersionNewer` and leaves its bytes
    unchanged.

## Scope

Not in this slice: blocking, the close rules, the gate budget and the record
of undisposed findings at a close (41b, Q2); settling in a closed session;
detecting that an edit undoes part of a change; adding a settlement to a
change already logged.

After this slice lands, the coordinator runs development builds only on
scratch state directories until 0.4.0 is released.

## What each side provides

The implementer reads `AGENTS.md` and the three house-style skills under
`.claude/skills/`. The coordinator provides `tl-test`, and runs `bun run
check`, `bun run docs`, or the suite when the sandbox refuses one of them.

## Task review

Codex task review `my7jvpk9-tr0g2s` (2026-12-28), ten findings. The
coordinator checked each against the code and accepted all ten.

- F1 (major): ruling 1 gave the wrong review for the state it describes: the
  scheduled review there is the between review. The coordinator had told the
  owner the same wrong thing, corrected it, and the owner confirmed ruling 1
  as it now reads (2026-12-28). Ruling 1 and fact 9.
- F2 (major): a settlement could be in force on the tree its finding was
  raised against, in a session from before 0.3.0. The definition of "in
  force", and facts 7 and 8. The new condition only takes states away from
  "in force", so the claims checked for ruling 8 still hold.
- F3 (minor): two sentences said more than the rules do. "Terms" and ruling
  8, with an example in ruling 11.
- F4 (major): two findings with one id may differ in file and summary.
  Ruling 7 refuses to settle such an id.
- F5 (minor): when a settled finding gets its own line in `tl account`.
  Ruling 13 and fact 14.
- F6 (minor): the root README, the actor, and the exception to deferred F4.
  Rulings 5 and 18.
- F7 (minor): the order of refusals, and missing cases. Facts 1 to 4.
- F8 (major): the oracle of fact 8 keeps the worktree apart from the current
  tree. Fact 8 and the text below the table.
- F9 (minor): one settled finding of two, and what fact 10 compares. Facts 9
  and 10.
- F10 (minor): the history for the "earlier" section, and the two outcomes
  of a long brief. Fact 12.

### Session record (my7khckh-m13h14, 2026-12-28 and 2026-12-29)

The session used the default schedule. Claude implemented and corrected.
Codex (`gpt-6.2-sol`) reviewed first and at each gate, and Claude
reviewed after each correction. The session opened on `db77695` with
task ruling T1. Claude cost $77.49 (implement $30.53 and $11.30;
corrections $10.05, $1.29, $9.93, and $10.87; reviews $0.44, $0.86,
$0.99, and $1.23). Codex ran on the owner's subscription, so tarlatan
recorded no cost in dollars for it.

Full checks ran on GitHub CI (Linux), each on the step's exact tree, and
the coordinator recorded them with `tl check waive`. The full suite did
not run on macOS.

- Implement (Claude, `my7khqui-i7n7xb`) ran out of context and reported
  incomplete work, tree `b37aa048`. CI failed on it (run 52364034492).
  With the owner's agreement, the coordinator returned the session to
  its opening tree with `tl back-up open`, put the work back as a logged
  change, and launched the implementer again (`my7nvs9p-6xp01b`). Tree
  `d7c59b06`, after a logged change that generated fact 13's golden
  file. CI passed (run 52376744909).
- Before the first review, a fresh agent reviewed ruling 8 again, and
  the coordinator answered its six findings with rulings A to F. By
  ruling A, a review covers a change only if tarlatan kept the tree at
  the end of the review, and that tree is the one the review was given.
- Review 1 (Codex, whole, `my7pzfyl-g3mm42`): three majors, two minors.
- Correct 1 (`my7q4ixq-m266zk`): all five. Tree `5f7e9f19`. CI failed
  because one test took longer than its time limit (run 52384863405),
  and the tests missed two of eight faults that the coordinator planted.
- Review 2 (Claude, `my7rpj8a-frgroz`): two majors, the two uncaught
  faults.
- Correct 2 (`my7rrhop-c60ssm`): both, and the time limit. Tree
  `ba8efb5e`. CI passed (run 52386996410), and the tests caught all
  eight faults.
- Review 3 (Claude, `my7scdop-evxpi0`): no findings.
- The coordinator changed the nine documents of the slice, tree
  `bdc6050e`. The prose review of the new text reached its limit of
  three rounds without a clean result. The coordinator fixed the last
  two strong findings, and no new auditor read those edits. Another
  agent compared the new text with the code and the rest of the
  documents, and found 14 older statements that the slice had made false
  or incomplete. The coordinator corrected them. CI passed (run
  52597884440).
- Review 4 (Codex, whole, gate, `my943vyd-qvyyy3`): two majors, two
  minors. The majors were gaps in the tests of facts 8 and 10. The owner
  granted one more correction.
- Correct 3 (`my94dckd-q7q5ub`): all four. Tree `85970d7a`. CI passed (run
  52605466600).
- Review 5 (Claude, `my95mn8s-wl2o88`): no findings.
- Review 6 (Codex, whole, gate, `my95ox2f-f12lh8`): two majors, five
  minors, none a fault in how settlements work. The coordinator planted
  three of the faults that Codex described, and the tests missed two.
  The owner granted a last correction and agreed to a stopping rule. If
  the next gate found a fault in behavior, the coordinator would stop
  and ask him. If it found only gaps in tests, comments, or documents,
  the coordinator would overrule them and leave them to the next
  session.
- Correct 4 (`my9ckxlq-bsfbn1`): all seven. Tree `ebbbc7d7`. CI passed (run
  52643721400), and the tests caught all sixteen planted faults.
- Review 7 (Claude, `my9eaj7h-6hzvfy`): one minor finding, about two
  stale comments. The coordinator corrected them and a third by hand,
  tree `5d0c8511`, and overruled the finding as fixed. CI passed (run
  52646210673).
- Review 8 (Codex, whole, gate, `my9ekknj-kbdqgt`): four minors. Under
  the stopping rule, the coordinator overruled them and left them to the
  next session. Q17 in `docs/backlog.md` lists them.
- The coordinator closed the session as finished, with the owner's OK,
  after four corrections. The owner had granted two of them beyond the
  limit.

The comparisons of "Done when" ran on copies of the state directory, on
tree `ba8efb5e`. Later steps changed only three things in `src/`: how a
brief prints a finding's id, the usage text, and comments. The
coordinator therefore did not run the comparisons again. The results
were:

- on 74 log cuts, `status` and `next --json` print the same as at the
  base;
- `my67a929-87fu0` is a logged change of dogfood-54 that deleted files.
  On the copy cut before it, the coordinator logged the same deletion
  with `--settles my65rq5m-kr97d1:F2`. The settlement then awaits a
  review, and the log is at format 6;
- v0.3.18 refuses that copy with `StoreVersionNewer` and leaves its bytes
  unchanged.

The landed tree is the session's final tree merged with two commits that
the coordinator had pushed to `assisted` since the session's base. The
account is `2026-12-28-dogfood-56-account.md`. `tl account` exited 0 and
reported the account complete. The account lists `docs/coordinating.md`
as the one file whose landed content differs from the session's final
tree.
