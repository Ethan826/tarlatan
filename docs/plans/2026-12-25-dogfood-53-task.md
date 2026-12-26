# dogfood-53: `tl account` says what became of every finding

Owner approval (2026-12-25): this task as drafted, and running it on the
normal schedule through the gate review.

This is the first slice of dogfood-41a, the finding ledger
(`2026-12-13-dogfood-41a-design.md`, with the owner's answers in
`2026-12-25-dogfood-41-decisions.md`). It only reads. It adds no event,
command or flag, and the log stays at format 5. Later slices show the
same ledger in `status` and `next`, then add the events (`change
--settles`, and overruling any finding).

## The problem, as the code stands (bbcba00)

`tl account` shows findings under the correction that could answer them,
or beside a logged change that names them (`account-correction-copy.ts`,
`account-named-findings.ts` in `src/features/`). Three things are
missing:

- a finding no correction followed is not shown. Dogfood-50's gate raised
  two, the owner overruled both, and its account names neither;
- a finding a back-up superseded is not marked as such;
- an answered finding does not say whether any review saw the answer.

So the owner cannot read, in one place, what became of each finding.

## The task

Add a section "Findings" to `tl account`, in text and in `--json`: every
finding the session raised, once each, with exactly one disposition and
what it rests on.

## Input domain

- Any session `tl account` accepts today, open or closed.
- The set is every finding of every review of the session that left a
  report (`ReportRecorded`), taken by the first case that applies:
  1. The review has a `FindingsRecorded`: the findings of its last one.
  2. Its outcome is usable, with no such record (logs from before that
     event; tarlatan's has eight): the findings block of its handoff.
  3. Its outcome is unusable and its handoff holds the
     `Review incomplete:` marker: the findings block of its handoff.
  4. Its outcome is unusable and its handoff, read intact, holds no
     marker: nothing, since it reported nothing that can be read.

  Handoffs are read at the recorded digest, as `account-handoff.ts` reads
  them, whether or not a correction followed. In cases 2 and 3 a block
  that decodes to an empty list gives no finding; a block that is absent
  or does not decode makes the review unreadable (ruling 5).
- The ledger covers the session's whole span, and its line is the line at
  the end of the span, also where the walk of the trees stops earlier (a
  retry, for example).
- A review on any line counts: current, superseded by a back-up, or
  withdrawn by a retry.
- Outside the set: task-review findings, and a review that left no
  report.
- The live decoder refuses two findings with one id in a reply, but the
  stored schema accepts them. Such a record gives one row per finding it
  lists, in its order, each with the disposition of that id. No finding
  is merged or dropped.

## Rulings (settled)

1. (Design 41a, "Dispositions"; settlement waits for its event.) Each
   finding has the first of these that applies:

   | Disposition | When |
   |---|---|
   | overruled | a `FindingOverruled` names its review and its id |
   | answered, reviewed | a usable correction on the current line answered it, and a usable review stands later on the current line |
   | answered, not reviewed | the same correction, and no such review |
   | not attributable | a usable correction on the current line followed its review, and the correction's findings copy is missing or free-form, so the log cannot say which findings it answered |
   | superseded | its review is not on the current line |
   | open | none of these |

   A correction answered a finding when its approved copy keeps the
   findings file contract and holds that finding's section. A finding the
   copy leaves out is not answered by it. An approved copy that is missing
   and one that is free-form are both "not attributable"; a missing one
   leaves the account incomplete, as today. The review cited for
   "answered, reviewed" is the first usable one after that correction on
   the current line: the first to see the answer.
2. (Coordinator.) "Not attributable" is the design's "answered (free-form
   copy)", under a name that does not claim an answer. It arises only for
   copies written before 0.3.11 or since lost.
3. (Coordinator.) The disposition is one pure, total function in
   `src/features/`, from the session's events, its line and the reads. It
   is written so that `status` and `next` can use it in the next slice.
   It decides nothing: no command rule reads it here.
4. (Coordinator.) Each row shows the qualified id, the severity as
   recorded, the finding's path if it names one, the disposition, and
   what it rests on: the ruling for overruled; the correction's round and
   operation, and the review's operation, for answered. Reviews come in
   log order, and findings in the reviewer's order. The section ends with
   one line that counts each disposition. With no finding it says so.
5. (Coordinator, from design 41a, "The set".) A review whose findings
   cannot be known gives one row, "findings unreadable", with the review's
   operation and the reason, in its place in the log order. That is a
   review of case 2, 3 or 4 whose handoff cannot be read at its digest
   (without the bytes, nobody can say whether an unusable review's handoff
   had the marker), and one of case 2 or 3 whose block is absent or does
   not decode. The account is then incomplete and exits as it does today
   for an unreadable handoff. The row is not a finding: the closing line
   counts such reviews on their own and says that the findings listed may
   not be all.
6. (Coordinator.) Everything the account prints today stays as it is, in
   text and in JSON, apart from the new section, the new JSON key and
   ruling 5. The section comes last. The reads the ledger adds change no
   existing justification, copy diagnostic or stop, and `complete` only
   through ruling 5. The new field of `Account` takes a constructor
   default, as `namedFindings` does, and `accountWith` keeps it, so it is
   there with `--to` too. An unreadable row does not stop the comparison
   with the landing when the final tree is verified.
7. (Coordinator.) Documentation: the layer READMEs, a `CHANGELOG.md` entry
   under "Unreleased", and `docs/coordinating.md` ("Accounting for the
   diff"). That section gets one paragraph, after the one on a completed
   back-up, which says what the new section lists, what each disposition
   means, and what an unreadable review does; and its list of reasons for
   exit 3 gains the unreadable review. The top-level README does not
   describe `tl account` and does not change.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a finding of the last review, with no correction after it and an overrule, is listed by its qualified id as overruled, with its ruling | today's account, which leaves it out |
| 2 | after a correction that answers F1 and leaves out F2, F1 is "answered, not reviewed" and F2 is open; after the next usable review, F1 is "answered, reviewed" and F2 is still open | the whole review counted as answered, or a review clearing what no copy answered |
| 3 | after a back-up to a point before a review, its findings are superseded; one of them that was overruled stays overruled | superseded findings dropped, or the order of the table changed |
| 4 | a correction a back-up removed answers nothing, and its findings return to open | an answer that outlives its correction |
| 5 | on the current line, with no usable replacement: an unusable correction with a valid approved copy answers nothing; an unusable review sees nothing | every correction counted as an answer; a crashed review counted as having seen one |
| 6 | a stopped review's findings are listed with no correction after it. An unusable review's handoff that is missing, or changed, or marked with its block absent or malformed, gives one "findings unreadable" row and exit 3, in text and in JSON; an intact unmarked one, and a marked one with an empty list, give no row and leave the exit alone | the review skipped in silence, or a row for a review that lost nothing |
| 7 | two reviews that both use the id `F1` give two rows, each with its own disposition | findings matched by the short id |
| 8 | a free-form copy, and separately a missing one, give "not attributable" for each of the review's findings that is not overruled; the missing one keeps its incomplete exit | a guess in either direction, or only one of the two handled |
| 9 | for any history the commands can produce, the rows' ids, in order, equal those an independently written oracle takes from the events | a finding lost, listed twice or out of order, with the total still right |
| 10 | today's text, with and without `--to`, is an exact prefix of the new text, and every JSON field but the new key is unchanged; the section says so when there is no finding | an existing line moved or reworded |
| 11 | the first of two usable reviews after a correction is the one cited; after a back-up over both that keeps the correction, its finding is "answered, not reviewed" | the last review cited, or a review no longer on the line |
| 12 | through the command, a session with a retry keeps today's stop and diagnostics, and still lists a finding raised and answered after the retry | a ledger that ends where the tree walk ends |
| 13 | a usable review with no `FindingsRecorded` lists its handoff's findings; with the handoff changed, one unreadable row | the oldest reviews left out in silence |
| 14 | a record with one id twice gives two rows | one of them dropped |

Fact 9 is a property test over reviews, corrections, back-ups, retries
and overrules, built on the generators of
`test/features/session-line.test.ts`. As that test does, assert that the
fixed run covers the cases that matter: a finding after a retry, a
superseded review, and a task review in the log, whose findings must not
appear. A second `FindingsRecorded` for one review, which no command
writes, gets a named example instead.

## Rules

- Do not loosen, delete or skip an existing test. Expected output changes
  only as ruling 6 says.
- House style (AGENTS.md): decision-core-architecture,
  readable-functional-code and effect-v4, module and declaration limits,
  80 columns, TSDoc on exports, no lint-disable comments.
- Run every shell command from the worktree root. Run the test files you
  change through `tl-test`, and give its result lines in the handoff.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files
  pass through `tl-test`, or the handoff says which could not run there
  and why. The coordinator runs the full suite on GitHub CI (Linux) for
  each step's exact tree, by the owner's ruling of 2026-12-25.
- The handoff lists every file changed and why, and maps each test fact
  to its test.
- Before the gate review, the coordinator runs the final tree's `tl
  account` on tarlatan's own closed sessions and records two results:
  - dogfood-50 (`my0yclxj-jb98j8`) lists nine findings: seven "answered,
    reviewed", and two overruled (R8 and R9);
  - for every closed session, the qualified ids listed equal those a
    separate script takes from the log and the handoffs, and any
    unreadable review is named. On 2026-12-25 every review handoff in
    tarlatan's state directory was present at its digest, so none is
    expected.

## Task review

Codex task review `my3hp0v3-7an5ox` (2026-12-25), seven findings, each
checked against the code and answered here. The coordinator also read
tarlatan's own log (70 sessions, 316 reviews with a report): eight usable
reviews have no `FindingsRecorded`, six of them with findings; six
reviews are `Unclassified`, three of those marked; no handoff is missing
or changed; no record repeats an id; no review has two records.

- F1 (major): which reviews count, and what an unreadable one does. The
  input domain gives the four cases, and ruling 5 the row, the exit and
  the count. Where the handoff is lost, the stricter reading holds: a row
  and an incomplete account. The oldest reviews (case 2) were missing from
  the draft and from the finding.
- F2 (major): evidence after the tree walk stops. The input domain says
  the whole span, ruling 6 keeps today's output, and fact 12 tests both.
- F3 (minor): which review is cited. Ruling 1 and fact 11.
- F4 (minor): two missing rejection cases. Facts 5 and 8.
- F5 (major): the property's domain and repeated ids. The input domain and
  facts 9 and 14; the property covers what commands produce.
- F6 (minor): the new field in fixtures and through the landing. Ruling 6
  and fact 10.
- F7 (minor): the humanizer skill is not in the worktree. The top-level
  README does not describe `tl account`, so it does not change. The
  other documents are written under `bun run prose`, as before.

### Session record (my3hvj2b-hktgmb, 2026-12-25)

Outside the measurement study. The default schedule: Claude implemented
and corrected; Codex (`gpt-6.2-sol`) reviewed first and at each gate, and
Claude reviewed after each correction. Opened on `3bd33c5` with task
ruling T1. Claude cost $20.81 (implement $12.00, corrections $6.51 and
$1.48, reviews $0.51 and $0.32); Codex used its plan.

Full checks ran on GitHub CI (Linux), not on this machine, by the
owner's ruling of 2026-12-25, each on the step's exact tree on a
throwaway `ci/` branch, and were recorded with `tl check waive`. The full
suite did not run on macOS.

- Implement (Claude, `my3hw0fv-gq9tzb`), tree `3ba9e12d`. CI passed (run
  51854018809, 912 test files).
- Review 1 (Codex, whole, `my3jkw6e-ikfuod`): one major, four minors, all
  accepted. F1: a review from before `FindingsRecorded` was read by
  today's one-block rule, not by the last block it was judged by (ruling
  R3). F2: events of another session (R4). F3 to F5: tests weaker than
  facts 12, 10 and 9 ask.
- Correct 1 (Claude, `my3jpz62-ggefwc`), tree `eca396a6`. CI passed (run
  51860557198, 913 test files).
- Review 2 (Claude, since the last review, `my3levb1-t46500`): no
  findings.
- Review 3 (Codex, whole, gate 1, `my3lglmp-ctvbfh`): one major, one
  minor. F1: a foreign approval still reached the ledger through a read
  reused from the justification. No command writes such an event, and
  tarlatan's log has none. The owner chose to fix both (R6).
- Correct 2 (Claude, `my3oxbg9-2s8xvf`), tree `bb097433`. CI passed (run
  51872802300, 913 test files).
- Review 4 (Claude, since the last review, `my3pck1f-wkhhnp`): one minor,
  a line of `docs/coordinating.md` too wide.
- Review 5 (Codex, whole, gate 2, `my3pdv86-c1s31d`): three minors. F1 and
  F2 are test strength; F3 is a missing condition in
  `docs/coordinating.md`.
- The four minors of reviews 4 and 5 were overruled under the owner's
  standing rule of 2026-12-13 and carried. The record commit makes the two
  documentation fixes, which no review has seen; the two about tests are
  on the roadmap.
- Closed finished with the owner's OK: two corrections, no grants.

On the final tree `bb097433` the coordinator ran `tl account` on
tarlatan's 70 closed sessions, with this code and with the base's:

- each session's ids, in order, equal those a separate script takes from
  the log and the handoffs: 841 findings, no unreadable review;
- by disposition: 322 answered and reviewed, 379 not attributable, 108
  overruled, 30 open and 2 superseded. None is "not attributable" after
  dogfood-38, the last session before the findings-file contract of
  0.3.11;
- dogfood-50 lists nine: seven answered and reviewed, two overruled;
- the old text is an exact prefix of the new, and the other JSON fields
  and the exit codes are the same.

The literals of fact 10 were taken from the new build, so the coordinator
ran the base's own code (`3bd33c5`) on the four cases in a scratch copy:
text and JSON are equal byte for byte. The prefix files did not change
after that.

The slice commit applies the reviewed diff exactly; its parent has two
commits the session's base lacks, which change only the roadmap and
`.github/workflows/check-parallel.yml`.
