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

- A session whose log holds zero or more back-ups, each a
  `BackUpRequested` followed by the `BackedUp` that completes it (same
  session, same target) and that the line accepts, as
  `session-current-tree.ts` decides.
- Outside the domain, still unsupported (fail closed, unchanged rows):
  a `BackUpIncomplete` or `BackUpUnverified`; a `BackUpRequested` with no
  completing `BackedUp` (pending at the end of the log, or followed by
  another event that ends the request); a `BackedUp` the line does not
  accept; every retry event; `StepEndedByOwner`.

## Rulings (settled)

1. (coordinator) A completed, accepted back-up is one row, kind
   "back-up", from the chain's tree before the request to the
   `BackUpRequested.tree`. It shows the target, the note, `keepCount`,
   and the request's and completion's log positions. It is not a gap
   row, even when its trees differ. Its justification is the owner's
   note; it names no findings.
2. (coordinator) The decision whether a back-up is accepted is the
   session fold's: reuse `backUpAccepted` and the request-matching rule
   of `session-current-tree.ts` through a shared function. Do not write a
   second rule that can disagree.
3. (coordinator) The steps a back-up supersedes keep their rows, in log
   order, as they stand today. The self-check composes every row,
   back-ups included, so the composition still equals the session's
   diff from its base to its final tree.
4. (coordinator) `--json` gains the row kind and its fields. The
   account is printed output, so no stored format changes: the log, the state
   files and the configuration do not change. List the new kind in the
   Format README's account section.
5. (coordinator) Documentation in the same change: `docs/coordinating.md`
   ("Accounting for the diff": a back-up no longer stops the walk; a
   pending, incomplete or unverified one still does), the Features and
   Format layer READMEs, and a `CHANGELOG.md` "Unreleased" entry. On the
   roadmap, mark Heald item 4 done by dogfood-46 and cite de-21.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a session with implement, `back-up open` (accepted), implement, review, close: the account exits 0, has one back-up row from the first implement's end tree to the open tree, a final tree, a passing self-check and a landing comparison | the walk stopping at the back-up, or no back-up row |
| 2 | the same with a back-up to an earlier attempt (not `open`), and with two back-ups in one session | only `open` handled, or only one back-up |
| 3 | a back-up whose restored tree equals the chain's tree still gets its back-up row, and no gap row | an empty row dropped, or a gap row invented |
| 4 | the superseded steps keep their rows unchanged, and the self-check composes to the session's diff | superseded rows dropped, or a self-check that skips them |
| 5 | `BackUpIncomplete`, `BackUpUnverified`, a pending `BackUpRequested` at the end of the log, and a `BackedUp` the line refuses each still stop the walk with today's unsupported row and exit 3 | a failed or unaccepted back-up followed |
| 6 | a retry and `StepEndedByOwner` still stop the walk as today | retry support slipped in |
| 7 | the account and the session fold agree on acceptance: a property over generated logs, where the account follows a back-up exactly when `session-current-tree.ts` moves the current tree to its request's tree | a second acceptance rule that can drift |
| 8 | `--json` shows the back-up row's kind, trees, target, note, `keepCount` and positions | the row only in text output |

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
