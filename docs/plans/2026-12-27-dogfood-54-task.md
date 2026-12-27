# dogfood-54: `tl status` and `tl next` say what became of every finding

Draft, 2026-12-27. The owner has not approved this task. Rulings 1 to 3
differ from the approved design and need his answer first.

This is the second slice of dogfood-41a, the finding ledger
(`2026-12-13-dogfood-41a-design.md`, with the owner's answers in
`2026-12-25-dogfood-41-decisions.md`), and the first part of Q1 in
`docs/backlog.md`. Dogfood-53 added the ledger to `tl account`. This task
shows the same ledger in `status` and `next`. It only reads: it adds no
event, command or flag, and the log stays at format 5. The next slice adds
the events (`change --settles`, and overruling any finding).

## The problem, as the code stands (73356ae)

- `status` and `next` show the findings of one review, the awaited one
  (`awaitedReviewOf`, `src/features/next.ts:170`). A finding of an
  earlier review that nobody answered is not shown. To see it, the
  coordinator has to run `tl account`.
- `next` calls each of those findings "overruled" or "open"
  (`overruledWord`, `src/format/next-findings.ts:60`). After a usable
  correction the awaited review is still the last review on the line, so
  a finding the correction answered reads "open". On 2026-12-27 the
  coordinator folded tarlatan's own log up to the end of dogfood-53's
  first correction (`my3jpz62-ggefwc`): `next` calls all five findings of
  review `my3jkw6e-ikfuod` "open", though all five were accepted for that
  correction.
- The ledger calls the same findings "answered, not reviewed". Printed
  beside today's lines, it would make `next` contradict itself.

## The task

Show the finding ledger of the open session in `status`, in `next`, and in
`next --json`, from the one function that `tl account` uses
(`findingLedger`, `src/features/finding-ledger.ts`).

## Input domain

- The open session, in any state an open session can be in, a held
  restore and a running attempt included. With no session open the ledger
  is empty, as the other fields about the open session are. A closed
  session is read with `tl account`.
- The findings in the ledger, their order and their dispositions are
  dogfood-53's: its "Input domain" and rulings 1, 2, 4 and 5 hold here.
- `status` and `next` may run while another command writes. The ledger is
  built from the events of the one log read `status` adopts, never from a
  second read. A file that appears, changes or goes while it is read gives
  what dogfood-53 gives for a missing, changed or unreadable file.
- A state directory with no log is unchanged (`NextStateMissing`, and what
  `status` prints for it).

## Rulings

Rulings 1 to 3 are proposed to the owner. The others are the coordinator's
and are settled once he approves the task.

1. (Proposed to the owner; differs from design 41a, "What is shown".) The
   text of `next` lists only the findings that still need something: those
   answered but not reviewed, not attributable, superseded, or open. It
   ends with the count of every disposition, as the account does. `status`
   and `next --json` list every finding. The reason is length: across the
   seven targets a session raised up to 45 findings, and in tarlatan one
   session in ten raised 27 or more, while the text of `next` is read
   before every launch.
2. (Proposed to the owner.) In the text of `next`, the word after each
   finding of the awaited review becomes its disposition in the ledger, in
   the account's words, in place of "open" or "overruled". The JSON keeps
   `overruled` as it is. A finding of the awaited review is then not
   listed a second time.
3. (Proposed to the owner; differs from design 41a, "What is shown".) No
   command is printed beside a finding. The design asks for "the commands
   that would dispose of it". Today `overrule` accepts only a finding of
   the awaited review, which `next` already judges on its own line, and
   nothing disposes of a superseded finding. The next slice adds those
   commands, and shows them.
4. One ledger. `status`, `next` and `tl account` call `findingLedger` with
   inputs built the same way. No second rule decides a disposition. On the
   same log and files, the three give the same entries.
5. The ledger decides nothing. Every verdict of `next`, every other field
   of `status` and `next`, and every exit code stay as they are, also when
   a review's findings are unreadable.
6. `status` gains one field, and `next --json` gains one with the same
   shape. No existing field changes, moves or goes. In `next`'s report the
   new field has a constructor default, as `gateOwed` has.
7. One read, one answer. Within one run, a handoff that the ledger reads
   and that the integrity lists or the stopped-review reading also judge
   gives one answer in both places (dogfood-14 review 2 F4; F4 of review
   `mxg5wfhv-semdxg`).
8. A problem is shown. `tl account` names a findings copy it could not
   read, and a state directory it could not list, in its justification,
   which `status` and `next` do not have. So the new field also names each
   such problem, with its path and reason, and the text of `next` prints a
   line for each. Otherwise a failed read would show only as "not
   attributable".
9. Reads only. No lock, no write, no file created, and no git command that
   today's `status` does not run. The state directory is listed only when
   the session has a correction whose review has findings. Files are read
   without blocking and without following a link, as `tl account` reads
   them. All of these reads go through the read-only `StatusContext`.
10. Every new value in the text of `next` is printed through
    `reversiblyPrintable`. A finding id that `overrule` cannot take keeps
    today's mark (`unprintableMark`).
11. Four modules this change is likely to touch are near the limit of 250
    lines: `src/program/status-reads.ts` (250), `src/features/next.ts` and
    `src/program/status-report.ts` (244 each), and `src/program/status.ts`
    (237). New code goes in new modules. Do not split the existing ones
    here.
12. Documentation, in the same slice: the layer READMEs; a `CHANGELOG.md`
    entry under a new "Unreleased" heading; `docs/coordinating.md`, one
    paragraph where it introduces `tl next` and `tl status` (line 101);
    and `docs/how-it-works.md`, "What `next` judges and presumes", which
    must say that the findings change no verdict.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | after a usable correction that answers F1 and leaves out F2, `next` reads "answered, not reviewed" for F1 and "open" for F2 | today's `next`, which says "open" for both |
| 2 | after the next usable review, `next`'s text leaves F1 out of its list but counts it as "answered, reviewed"; `status` and `next --json` still list it, with the correction and the review | a finding that leaves the text and the count, or leaves the JSON |
| 3 | a finding of an earlier review that no copy answered is still listed as open when a later review is the awaited one | a list built from the awaited review alone |
| 4 | after a back-up over a review, `next` lists that review's findings as superseded | findings dropped with their review |
| 5 | no finding appears twice in `next`'s text, and a finding of the awaited review never reads "open" on one line and something else on another | the new list printed beside the old lines |
| 6 | for any history the commands can produce, up to a session still open, the entries of `status`, `next --json` and `tl account` are equal | a second rule for dispositions, or inputs built differently |
| 7 | for the same histories, every verdict of `next`, and every field of `status` and `next` but the new one, equal those of the base | a ledger that changes a verdict or an existing field |
| 8 | a review whose handoff is missing gives an unreadable entry in `status` and `next`, and so does one whose handoff changed; exit codes and verdicts stay as they were | a crash, a silent skip, or a new refusal |
| 9 | `status`, `next --json` and `next`'s text give the path and reason of a findings copy that cannot be read; the same holds for a state directory that cannot be listed | the finding shown as "not attributable" with nothing said about the failed read |
| 10 | a handoff replaced between two reads of one run is judged the same way everywhere that run shows it | intact in one list and changed in another |
| 11 | with no session open, the ledger is empty, `next`'s text is what it is today, and the state directory is not listed | the ledger of the last closed session, or a read made for nothing |
| 12 | an open session with no correction does not list the state directory | a listing on every run |
| 13 | a FIFO named as a findings copy does not block `status`, and a link is not followed | a plain read of whatever has the name |
| 14 | while another process holds the session lock and appends to the log, `status` and `next` still answer, and they write nothing | a lock taken, or a second log read whose events differ from the state shown |
| 15 | a finding id, a severity and a path that hold a line break or an escape add no line to `next`'s text | a value printed as it is |
| 16 | a `next --json` report from before this change still decodes with the new schema | a new field that is required |

Facts 6 and 7 are property tests on the histories of
`test/features/finding-ledger-history.ts`, extended to sessions that are
still open. The fixed run must cover a running attempt, a held back-up, a
superseded review and a stopped review. For fact 7, the expected
values come from the base's code; the new build must not produce them.

## Rules

- Do not loosen, delete or skip an existing test. Expected output changes
  only as rulings 1, 2 and 6 say. The tests that fix `next`'s "open" and
  "overruled" words may change where ruling 2 changes the word:
  `test/format/next.test.ts`, `test/format/next-escapes.test.ts` and
  `test/program/next-unprintable.test.ts`. The handoff lists every
  expected value changed.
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
  each step's exact tree.
- The handoff lists every file changed and why, and maps each test fact
  to its test.
- Before the gate review, the coordinator runs the final tree on a copy of
  tarlatan's state directory and records two results:
  - with the log cut at the end of dogfood-53's first correction, `next`
    calls the five findings of review `my3jkw6e-ikfuod` "answered, not
    reviewed";
  - with the log cut before the close of each of tarlatan's 71 sessions,
    the entries of `status` equal those of `tl account` on the same cut.

## Scope

Not in this slice: any new event or command, settlement, overruling a
finding of another review, close rules, and splitting existing modules.

The change adds a field to printed JSON, changes words in `next`'s text,
and changes no on-disk format, so by the rules of `docs/releasing.md` it
can ship in a 0.3.x release.

This is the first session on tarlatan after the reform, so it is number
one in the count toward the next sweep slice.
