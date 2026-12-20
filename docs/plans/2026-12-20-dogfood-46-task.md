# dogfood-46: `tl account` follows a back-up

Owner approval (2026-12-19): the queue's item 4 ("I approve of all of
that"). Reported twice:

- Heald's coordinator, feedback item 4
  (`~/Desktop/tarlatan-feedback/heald.md`): `tl account --session
  mxqzxz12-xnlxue --to b0e50e78...` exits 3 with "unsupported: back-up
  requested, at 2552", "Final tree: unknown" and "landing not compared",
  so the documented landing order blocks the push until the owner steps
  in.
- durable-effect's coordinator, 2026-12-20, on tarlatan 0.3.13: session
  `mxuslkel-5oqftn` (de-21), after `back-up open` with the owner's OK,
  exits 3 with "unsupported: back-up requested, at 2241", "Final tree:
  unknown", "Self-check: not run" and "landing not compared". The
  coordinator compared the trees by hand.

## The problem, as the code stands (a1af107)

- `src/features/account-walk.ts:93-117`: `unsupportedReason` stops the
  walk at any `BackUpRequested` and at any `BackedUp`,
  `BackUpIncomplete` or `BackUpUnverified` (dogfood-40b1 ruling 3, fail
  closed). After the stop the account has no final tree, runs no
  self-check and compares no landing.
- The session fold already follows a back-up:
  `src/features/session-current-tree.ts:176-183` takes, for a `BackedUp`
  the line accepts (`backUpAccepted`, `:194-197`: it names the session
  and its target is a position the line can move to), the tree of the
  held `BackUpRequested` with the same target. `BackUpRequested`
  (`src/domain/retry-events.ts:133-143`) records that `tree`, the target,
  `keepCount` and the owner's `note`.
- So the account stops at a state `tl status` reads without trouble, and
  a harmless back-up and a real mismatch both exit 3.

## The task

Let the account walk through a completed, accepted back-up: the chain
moves to the restored tree with a row that names the back-up, the walk
goes on, and the self-check and landing comparison run as for any other
session.

## Input domain

The supported back-up is a pair, read as the session fold reads it
(`src/features/session-restore-steps.ts:24-73`):

- a `BackUpRequested` for the account's session, which holds the
  session; then, with no other restore event of the session between
  them (no second request, retry event, incomplete or unverified
  result), the `BackedUp` of the same session and the same target that
  releases it, accepted by the line at that event;
- events of other kinds may stand between the two (rulings and owner
  events the log allows while a restore is held); they are walked as
  today.

Everything else that involves a restore stays unsupported and stops the
walk with today's row, at the position of the first event that breaks
the pair: a `BackUpIncomplete` or `BackUpUnverified` (even if a later
`BackedUp` follows: a failed restore followed by a successful rerun is
outside this slice); a request still held at the end of the log; a
second request before the first completes; a `BackedUp` with no held
request, for another session or target, or refused by the line; a
duplicate completion; every retry event; `StepEndedByOwner`. The
reason names the event, as the existing reasons do (`back-up requested`
for an unpaired request, `back-up result` for an unpaired or failed
result).

## Rulings (settled)

1. (coordinator) A completed, accepted back-up is one row, JSON kind
   `row-back-up`, shown as "back-up", following the row kinds in
   `src/domain/account-vocabularies.ts:14-22` (do not register the bare
   word `back-up` as a closed name: it collides with the CLI's command
   word, `src/facade/cli-owner-arguments.ts:53`). It runs from the chain's tree before the request to the
   `BackUpRequested.tree`. It shows the target, the note, `keepCount`,
   and the request's and completion's log positions. It is not a gap
   row, even when its trees differ. Its justification is the owner's
   note; it names no findings, even when the note quotes a qualified
   finding id (unlike a logged change,
   `src/features/account-justified.ts:179-205`). The row's tree is the
   request's recorded `tree`, which can differ from the target's own kept
   tree (`src/program/back-up.ts:132-149`); the account reads that tree's
   paths like any other link, and a failed read stops the walk as a
   failed read does today.
2. (coordinator) The decision whether a back-up is accepted is the
   session fold's: reuse `backUpAccepted` and the request-matching rule
   of `session-current-tree.ts` through a shared function, evaluated at
   the completion event. Do not write a second rule that can disagree.
3. (coordinator) The steps a back-up supersedes keep their rows, in log
   order, as they stand today. The self-check composes every row,
   back-ups included, so the composition still equals the session's
   diff from its base to its final tree.
4. (coordinator) `--json` gains the row kind and its fields. The
   account is printed output, so no stored format changes: the log, the state
   files and the configuration do not change. List the new kind in the
   Format README's account section.
5. (coordinator) Documentation in the same change: `docs/coordinating.md`
   ("Accounting for the diff": a completed back-up no longer stops the
   walk; the cases outside the input domain still do),
   `docs/how-it-works.md:108` (its blanket rejection of back-ups), the
   Domain README's enumerations (`src/domain/README.md:353-355`), the
   Features and Format layer READMEs, and a `CHANGELOG.md` "Unreleased"
   entry that lists the new `--json` row kind (printed JSON is part of
   the compatibility surface, so the release notes must mention it). Add a roadmap
   line that dogfood-46 answered Heald's feedback item 4 and de-21's
   report.
6. (coordinator) Landing discrepancies stay as today: a complete account
   that finds landing differences still exits 0 and lists them
   (`test/program/account-landing-git.test.ts:111-148`). The exit
   policy stays as it is.
7. (coordinator, task review F1) Who runs what, as in dogfood-40b1's
   ruling 9: the implementer writes every test and runs only
   `bun run docs`, `bun run check` and `rg`; the coordinator runs
   `tl check` (the full suite) and, after the session, the account
   read-only against the closed sessions it can read. Every input the
   implementer needs is in the worktree; the feedback files cited above
   are provenance only.
8. (coordinator, task review F10) Registering `row-back-up` in the closed
   vocabulary is in scope: `eslint.rules.vocabularies.js`,
   `lint-fixtures/src/features/bare-names.ts`, and the distinct-name
   count in `test/lint/fixtures.test.ts:114` (90 to 91).

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a session with implement, `back-up open` (accepted), implement, review, close: the account exits 0, has one back-up row from the first implement's end tree to the open tree, a final tree, a passing self-check and a landing comparison | the walk stopping at the back-up, or no back-up row |
| 2 | the same with a back-up to an earlier attempt (not `open`), and with two completed back-ups in one session (converting the fixture at `test/program/account-unsupported-cases.ts:148-159` and dogfood-25's case in `account-unsupported.test.ts:78` to successful coverage) | only `open` handled, or only one back-up |
| 3 | a back-up whose restored tree equals the chain's tree still gets its back-up row, and no gap row | an empty row dropped, or a gap row invented |
| 4 | the superseded steps keep their rows unchanged, and the self-check composes to the session's diff, including a back-up whose request `tree` differs from the target's kept tree; a failed read of the restored tree stops the walk | superseded rows dropped, a self-check that skips them, or the target's kept tree used in place of the request's |
| 5 | each case outside the input domain (incomplete, unverified, pending at the end, second request, completion without request, other session, other target, refused by the line, duplicate completion, failure then completion) stops the walk with today's reason at the exact position, the rows before it unchanged, final tree unknown, no self-check, no landing comparison, exit 3 | a failed or unpaired back-up followed |
| 6 | a retry and `StepEndedByOwner` still stop the walk as today; the shared CLI coverage and the exhaustive rendering fixture still pass | retry support slipped in |
| 7 | over generated logs restricted to the supported domain, the account follows a back-up exactly when the session fold accepts its completion event (judged at that event; a change in the current tree's value proves nothing on its own) | a second acceptance rule that can drift |
| 8 | text and `--json` both show the back-up row's kind, trees, target, note, `keepCount` (both values tested) and both positions, asserted separately; a note quoting a qualified finding id attributes no finding | the row only in one output, or a note read as findings |

## Rules

- Do not loosen, delete or skip an existing test. Tests that assert a
  back-up stops the walk change to rows 1 to 4; name each in the
  handoff with why.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json` or `bun.lock`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes;
  where the implementer cannot run the suite, the handoff says so and
  lists the tests it wrote or changed.
- The handoff lists every file changed and why, and which test covers
  each row.

## Task review

Codex task review `mxw6psxo-661z3x` (2026-12-20, at a1cb627) requested
changes with ten findings, each checked against the code; none needed
the owner. F1: ruling 7. F2: the input domain defines the pair and every
unsupported case with its position. F3: ruling 1 names `row-back-up`.
F4: ruling 5. F5: row 7 restricted to the supported domain and judged
at the completion event. F6: row 5. F7: ruling 1 and row 4 (the
request's tree, a failed read). F8: row 8. F9: row 2 names the fixtures
to convert. F10: ruling 8.

### Session record (mxw75923-wgbwbj, 2026-12-20)

Opened on `7c26f09` with task rulings T1 to T10. Live draws, wave w1,
period 2: implementer `fc15c589`, Codex (`gpt-6.2-sol`); corrector
`fe4b249f`, Claude (Opus 5.5), which also reviewed (`self_review`).
Claude cost $3.41 (reviews $0.91, $0.85 and $0.67; corrections $0.68 and
$0.30); Codex used its plan.

- Implement (Codex): `tl check` `mxw7j0rm-ic7m31` failed one test,
  `tl-test-signals` "on SIGHUP kills the group" (no heartbeat before the
  signal), outside the task; the file passed 5 of 5 alone right after,
  and the load average was about 14 during the check. Live outcome
  recorded literally: required [check, docs, suite] [true, true,
  false], success false (`7d3d43ad`), with a note.
- Review 1 (Claude, whole): 1 minor. Row 7's property generated only
  back-ups the line accepts, so it could not fail. The witness frozen
  for the corrector draw was a mutant: replacing the account's
  `backUpAccepted(state.line, result)` with `true` must make the
  property fail at an assertion (false on the incoming tree
  `de371c9f`).
- Correction 1 (Claude): the property now generates refused
  completions; `tl check` `mxw87kps-7i9ftm` passed; the witness passes on
  `a5f45f43`. Live outcome: success (`a9d9344a`).
- Review 2 (Claude): 1 minor (a garbled TSDoc sentence), 2 nits (a
  roadmap line inside another paragraph, a missing blank line).
  Correction 2 (Claude, comments and docs only); `tl check` passed.
- Review 3 (Claude, whole): clean, the gate. Closed finished by the
  owner: 2 built-in rounds, no grants, no overrules.
