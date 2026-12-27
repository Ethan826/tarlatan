# dogfood-54: `tl status` and `tl next` say what became of every finding

Owner approval (2026-12-27): rulings 1 to 3, the task as revised after the
Codex task review, and running it on the default schedule through the gate
review. The coordinator asks him again before the close, the landing and
any push to `assisted`.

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

Rulings 1 to 3 are the owner's (2026-12-27). The others are the
coordinator's. All are settled.

1. (Owner; differs from design 41a, "What is shown".) The
   text of `next` lists only the findings that still need something: those
   answered but not reviewed, not attributable, superseded, or open. It
   ends with the count of every disposition, as the account does. `status`
   and `next --json` list every finding. The reason is length: across the
   seven targets a session raised up to 45 findings, and in tarlatan one
   session in ten raised 27 or more, while the text of `next` is read
   before every launch.
2. (Owner.) In the text of `next`, the word after each
   finding of the awaited review becomes its disposition in the ledger, in
   the account's words, in place of "open" or "overruled". The JSON keeps
   `overruled` as it is. Every finding of the awaited review keeps its
   line, also when it is overruled or answered and reviewed: ruling 1's
   filter applies to the findings of the other reviews, which are listed
   after them. So each entry of the ledger is printed at most once. A
   record that lists one id twice has two entries, and both are printed
   (dogfood-53, "Input domain").
3. (Owner; differs from design 41a, "What is shown".) No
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
   new field has two defaults, both empty: one when the report is built and
   one when JSON without the key is decoded. `gateOwed` has only the first,
   because `Schema.withConstructorDefault` does not apply to decoding.
7. One read, one answer. Within one run, a handoff that is a regular file
   directly in the state directory is read once, and the ledger, the
   integrity lists and the stopped-review reading all judge those bytes
   (dogfood-14 review 2 F4; F4 of review `mxg5wfhv-semdxg`).

   Any other handoff path is the one exception. Today's `status` follows a
   link and reads outside the state directory; `tl account` does neither.
   There ruling 5 comes first: the existing fields and verdicts stay as
   they are, and the ledger gives an unreadable entry, as the account does.
   No tarlatan command writes such a path.
8. A problem is shown. `tl account` names a findings copy it could not
   read, and a state directory it could not list, in its justification,
   which `status` and `next` do not have. So the new field also names each
   such problem, with its path and reason, and the text of `next` prints a
   line for each. Otherwise a failed read would show only as "not
   attributable". The problems are those of the ledger's own scan of the
   directory, which `correctionsFor` (`account-ledger-reads.ts`) drops
   today. An approved copy that no file matches is not a problem of this
   kind, since it has no path to name: it shows as "not attributable", as
   today. What `tl account` prints and its exit codes do not change.
9. Reads only. No lock, no write, no file created, and no git command that
   today's `status` does not run. The state directory is listed only when
   the session has a correction whose review has findings. Files are read
   without blocking and without following a link, as `tl account` reads
   them. All of these reads go through the read-only `StatusContext`.
10. Every new value in the text of `next` is printed through
    `reversiblyPrintable`, once: `renderNext` already escapes each line, so
    a value must not be escaped before it. A finding id that `overrule`
    cannot take keeps today's mark (`unprintableMark`).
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
| 5 | each ledger entry has at most one line in `next`'s text; an overruled finding of the awaited review keeps its line; a record with one id twice gives two lines | the new list printed beside the old lines; the filter applied to the awaited review; lines merged by id |
| 6 | for any history the commands can produce, up to a session still open, the entries of `status`, `next --json` and `tl account` are equal, in order | a second rule for dispositions, or inputs built differently |
| 7 | for the same histories, changing only what the ledger reads (each copy and each needed handoff present, missing or changed) changes no verdict of `next` and no field of `status` or `next` but the new one, except the fields that judge that same handoff today | a ledger that changes a verdict or an existing field |
| 8 | a review that recorded no findings and whose handoff is missing gives an unreadable entry in `status` and `next`, and so does one whose handoff changed; a review with recorded findings still lists them after its handoff is lost; exit codes and verdicts stay as they were | a crash, a silent skip, a new refusal, or recorded findings thrown away |
| 9 | `status`, `next --json` and `next`'s text give the path and reason of a findings copy that cannot be read; the same holds for a state directory that cannot be listed | the finding shown as "not attributable" with nothing said about the failed read |
| 10 | a reader that gives other bytes on a second read shows that each handoff's content is read once in a run, on the digest path and on the stopped-review path; a handoff that is a link to the right bytes keeps today's fields and verdicts and gives an unreadable entry | two reads that happen to agree; a link that changes an existing field |
| 11 | after a session with findings has closed, the ledger and its problems are empty, `next`'s text is what it is today, and the state directory is not listed | the ledger of the last closed session, or a read made for nothing |
| 12 | an open session with no correction does not list the state directory, nor does one whose only correction followed a review with no findings; with two corrections that qualify it is listed once | a listing on every run, or one for each correction |
| 13 | a FIFO or a link named as a findings copy is skipped; a regular file replaced by a FIFO or a link after it was inspected neither blocks nor is followed, and is named as a problem | a safe inspection followed by a plain open |
| 14 | while another process holds the session lock and appends to the log, `status` and `next` still answer, and they write nothing; when `status` adopts a second log read, the ledger is built from that read's events; no git command runs that today's `status` does not run | a lock taken, a ledger from the read that was dropped, or a new git call |
| 15 | a finding id, a severity, a path and a problem's reason that hold a line break, an escape or a backslash are printed in exactly the reversible form | a value printed as it is, or escaped twice |
| 16 | a `NextSummary` report saved from the base, without the new key, decodes, and the new field is empty | a new field that is required; a default that only the constructor applies |

Facts 6 and 7 are property tests on the histories of
`test/features/finding-ledger-history.ts`, extended in two ways: to
sessions that are still open, and with correction copies that have the
approved digest and keep the findings-file contract, which the generator
does not write today. The fixed run must cover a running attempt, a held
back-up, a superseded review and a stopped review. It must also reach
"answered, reviewed", "answered, not reviewed" and "not attributable" at
least once each, since three empty ledgers are also equal.

The comparison with the base's own code is the coordinator's (see "Done
when"), because an editor has no copy of the base to run.

## Rules

- Do not loosen, delete or skip an existing test. Expected output changes
  only as rulings 1, 2 and 6 say. The tests that fix `next`'s "open" and
  "overruled" words may change where ruling 2 changes the word:
  `test/format/next.test.ts`, `test/format/next-escapes.test.ts` and
  `test/program/next-unprintable.test.ts`. So may the three texts that
  `test/program/next.test.ts` compares, in `test/fixtures/next/`:
  `correction-awaited.txt`, `corrections-exhausted.txt` and
  `backed-up-past-review.txt`. The handoff lists every expected value
  changed.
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
- Before the gate review, the coordinator runs the final tree and the
  session's base commit on copies of tarlatan's state directory, and
  records the results. The account and the ledger read a handoff only
  directly in the state directory, so in each copy the recorded paths are
  rewritten to the copy. First the coordinator checks the copy itself: a
  stopped review whose handoff is known to be intact gives its findings.
  Then:
  - with the log cut at the end of dogfood-53's first correction, `next`
    calls the five findings of review `my3jkw6e-ikfuod` "answered, not
    reviewed";
  - with the log cut before the close of each of tarlatan's 71 sessions,
    the entries of `status` equal those of `tl account` on the same cut;
  - on the same cuts, `status` and `next --json` equal the base's once the
    new field is removed.

## Scope

Not in this slice: any new event or command, settlement, overruling a
finding of another review, close rules, and splitting existing modules.

The change adds a field to printed JSON, changes words in `next`'s text,
and changes no on-disk format, so by the rules of `docs/releasing.md` it
can ship in a 0.3.x release.

This is the first session on tarlatan after the reform, so it is number
one in the count toward the next sweep slice.

## What each side provides

The implementer reads `AGENTS.md` and the three house-style skills under
`.claude/skills/` (Codex reaches them through `.agents/skills`), and edits
none of them. `bun run check` calls `git ls-files`, and `bun run docs`
writes `site/`. The coordinator provides `tl-test`, and runs any of these
that the sandbox refuses.

## Task review

Codex task review `my5f9tl9-oeaonx` (2026-12-27), eleven findings. The
coordinator checked F3 to F7, F9 and F10 against the code, and accepted
all eleven.

- F1, F2 and F11 (minor): inputs and prerequisites. "What each side
  provides".
- F3 (major): on a copied state directory, both commands could agree only
  because both refuse the recorded paths. "Done when" rewrites the paths
  and first checks that a known handoff reads.
- F4 (major): `status` follows a link that the account refuses, so rulings
  5, 7 and 9 conflicted. Ruling 7 now says which comes first; facts 10 and
  13 test it.
- F5 (major): two readings of rulings 1 and 2. Ruling 2 now says that the
  awaited review keeps every line, and that repeated ids are kept.
- F6 (minor): which problems are shown. Ruling 8.
- F7 (major): the property could pass on empty ledgers, and an editor
  cannot run the base. "Tests" and "Done when".
- F8 (major): reads, listings, replaced files and git calls. Facts 10, 12,
  13, 14 and 15.
- F9 (minor): the three expected texts. "Rules".
- F10 (minor): a default for decoding too. Ruling 6 and fact 16.

### Session record (my61qrfs-fseef0, 2026-12-27)

The default schedule: Claude implemented and corrected; Codex
(`gpt-6.2-sol`) reviewed first and at the gate, and Claude reviewed after
the correction. Opened on `cac4ea5` with task ruling T1. Claude cost
$28.38 (implement $24.01, correction $3.72, review $0.65); Codex used its
plan.

Full checks ran on GitHub CI (Linux), each on the step's exact tree on a
throwaway `ci/` branch, and were recorded with `tl check waive`. The full
suite did not run on macOS.

- Implement (Claude, `my61rgkg-3mo2nt`), tree `b02d7f35`. CI failed (run
  52149101540) on one test, `production-flush-wiring.test.ts`: its list of
  the modules that may import Runtime's `stateFiles` named
  `status-reads.ts`, and the import had moved to `status-state-reads.ts`.
  Ruling R2 set the fix, one entry replaced.
- Review 1 (Codex, whole, `my65rq5m-kr97d1`): two majors, five minors, all
  accepted. F1: the failed test. F2: five scratch files left by the
  implementer. F3: a handoff whose first read failed was read again by the
  older readers, so one run could call it both unreadable and intact
  (ruling R6). F4 to F6: tests weaker than facts 10, 13 and 14 ask. F7: two
  documents behind the new wording.
- Correct 1 (Claude, `my65wj24-wk0327`): all but F2. The coordinator then
  deleted the five scratch files, since an editor cannot, and logged it
  (`my67a929-87fu0`, ruling R5). The account therefore lists F2 as open.
  Tree `53017e2b`. CI passed (run 52154825711).
- Review 2 (Claude, since the last review, `my67hl98-vdgh0m`): no
  findings.
- Review 3 (Codex, whole, gate, `my67jci9-quvwyu`): three minors. F1: the
  lines of earlier reviews' findings leave out `unprintableMark`, against
  ruling 10. F2: the property of fact 7 tries at most one of missing or
  changed for each handoff on one history. F3: `openSpanOf` builds every
  session's span to take the last (21 ms on tarlatan's log of 9,407
  events, 223 ms on ten times that).
- The owner approved overruling the three and carrying them to the next
  slice of Q1, whose entry in `docs/backlog.md` lists them.
- Closed finished with the owner's OK: one correction, no grants.

The comparisons of "Done when" ran on copies of the state directory, on
the implementer's tree and again on the final one, and all hold on both:

- the copies read: each session's ids equal those a separate script takes
  from the log and the handoffs (71 sessions, 852 findings), the intact
  handoffs of 11 stopped reviews among them;
- with the log cut at the end of dogfood-53's first correction, `next`
  calls the five findings of `my3jkw6e-ikfuod` "answered, not reviewed";
- with the log cut before the close of each session, the entries of
  `status` and `next --json` equal those of `tl account`;
- on all 72 cuts, `status` and `next --json` equal the base's in value and
  key order once the new field is removed, with the same exit codes.

The tree of the slice commit is the reviewed tree. The account is
`2026-12-27-dogfood-54-account.md`; it is complete, exit 0.
