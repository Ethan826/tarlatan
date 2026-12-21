# dogfood-49b1: no recursion in src, ahead of the skills v4 lint

Owner approval (2026-12-21): skills v4.0.0 comes into tarlatan in
three slices. 49a moved the lint toolchain (landed 33d3402). This
slice, 49b1, rewrites every recursive component in `src/` as a
stack-safe combinator. 49b2 then vendors v4.0.0 and turns on its
recursion rule and audit, which fail the check on any recursion that
remains. Owner rulings of the same day: aim for zero approved
recursions, and an implementer that cannot rewrite a component stops
and reports it rather than proposing a bound.

## The problem, as the code stands (33d3402)

The effect-v4 skill at v4.0.0 ("Reach for the combinator") and
readable-functional-code (rule 10) require stack-safe combinators in
place of recursion, unless the owner approves a fixed bound. Its lint
rule `rigor/no-unbounded-recursion` (the skills repository at v4.0.0,
`skills/effect-v4/lint/recursion.rule.js`) reports each cyclic
strongly connected component of same-module calls. The coordinator ran
that rule alone over `src/` on 33d3402 (2026-12-21, typed parser, no
approvals). It reports 19 components, each `unapproved-scc`, at the
first member's line:

| # | Site | Kind | Members |
|---|---|---|---|
| 1 | `src/format/commondir-file.ts:32` | sync | `withoutLineEnds` |
| 2 | `src/format/test-command-patterns.ts:83` | sync | `effectivePattern` |
| 3 | `src/program/await-check.ts:70` | Effect | `checkWait`, `nextCheckRound` and three inner callbacks |
| 4 | `src/program/await-loop.ts:99` | Effect | `round`, `nextRound` and three inner callbacks |
| 5 | `src/program/status-check-state.ts:114` | Effect | `judgedOver`, `rereadJudged` and three inner callbacks |
| 6 | `src/runtime/binding-file.ts:140` | sync | `writeAll` |
| 7 | `src/runtime/canonical-path.ts:24` | Effect | `canonicalPathOf` and one inner callback |
| 8 | `src/runtime/check-files.ts:99` | sync | `filled` |
| 9 | `src/runtime/launch-path-resolution.ts:127` | sync | `walked`, `steppedInto`, `followedLink` and two callbacks |
| 10 | `src/runtime/raw-output.ts:91` | sync | `writeAll` |
| 11 | `src/runtime/snapshot-refs.ts:200` | sync | `looseNamesUnder` and one callback |
| 12 | `src/runtime/state-file-publish.ts:192` | sync | `writeAll` |
| 13 | `src/runtime/task-path-resolution.ts:72` | sync | `walked`, `steppedInto`, `followedLink` and two callbacks |
| 14 | `src/runtime/test-grace.ts:32` | Effect | `watchGrace`, `afterGraceEvent` and three callbacks |
| 15 | `src/runtime/test-grace.ts:120` | Effect | `awaitHolderExit` and three callbacks |
| 16 | `src/runtime/test-launch-files.ts:139` | sync | `writeAll` |
| 17 | `src/runtime/test-lifecycle.ts:47` | Effect | `running`, `onRunningEvent` and three callbacks |
| 18 | `src/runtime/test-output.ts:130` | sync | `readFrom` |
| 19 | `src/runtime/test-stdout.ts:182` | Effect | `writeFrom` and one callback |

The 12 synchronous components grow the call stack with their input:
the number of partial writes or reads, path components, links,
trailing line ends, leading `./` prefixes or directory depth. The 7
Effect components are already stack-safe under Effect's runtime, but
the rule cannot tell, and the skill asks for the named combinator.

## The task

Rewrite each of the 19 components so that no function in `src/` calls
itself, directly or through other functions of its module, including
through callbacks it passes. Behavior stays the same in every case.
Add the stack tests below.

## Input domain

- Every input each function accepts today, with the same results,
  errors and effects in the same order. The rewrite changes how a loop
  is expressed, never what it does: the same system calls with the same
  arguments, the same pauses and polling intervals, the same limits
  (for example the link limit `maximumLinks` in the path walks), the
  same error values.
- Inputs large enough to overflow the stack today (rows 1, 2, 6, 8 to
  13, 16 and 18) must now complete with the result the old code gives
  on inputs small enough to finish.

## Rulings (settled)

1. (Owner.) Zero approved recursions. Do not add a `@recursionBound`
   tag, an approvals manifest, or any recursion anywhere else. If a
   component cannot be rewritten as a combinator without changing its
   behavior, stop, leave that component as it is, and say why in the
   handoff.
2. (Coordinator.) Use the effect-v4 skill's combinators: `Array.unfold`,
   `Iterable.unfold`, `Array.reduce` and `Array.reduceRight` for
   synchronous iteration; `Effect.whileLoop`, `Effect.repeat` with a
   `Schedule`, or `Effect.forever` with an exit condition for effectful
   loops. Use no loop statements, `let`, mutation, `throw`, `try` or
   lint-disable comments; the existing lint already bans them.
3. (Coordinator.) Each rewrite stays in its own module. The four
   `writeAll` functions (rows 6, 10, 12, 16) and the two readers (rows
   8, 18) may each share one new helper in `src/runtime/`, in a module
   with TSDoc, a test file and a module comment, but do not merge
   unrelated components to save lines.
4. (Coordinator.) A step function that the combinator repeats must be
   named, at module scope, with TSDoc (readable-functional-code).
   A component's existing doc comment is updated, not deleted. In
   particular, the words "a self tail call" go.
5. (Coordinator.) The coordinator runs the recursion rule after the
   implementer and after each correction, and records the count of
   `unapproved-scc` reports with `tl ruling add`. The implementer
   cannot run it, because it lives outside the worktree. The
   acceptance count is zero, or the components ruling 1 lets stand.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each synchronous component in rows 1, 2, 6, 8 to 13, 16 and 18 finishes on an input that overflows the stack on 33d3402, with the result the old code gives on a small input of the same shape: for example `withoutLineEnds` on 200,000 trailing `\n`, `effectivePattern` on 200,000 leading `./`, a `writeAll` or reader whose injected write or read moves one byte at a time over 200,000 bytes, a path walk over 200,000 `.` components | a test that passes on 33d3402 (input too small), or that compares only the type or length of the result |
| 2 | each Effect component in rows 3, 4, 5, 7, 14, 15, 17 and 19 keeps its existing tests passing unchanged; where a component has no test of its loop running more than once, one is added that runs it at least three rounds and checks each round's effect in order | a loop that stops after one round, skips the pause, or reorders its reads |
| 3 | the path walks keep their link limit: a chain of `maximumLinks + 1` links is refused exactly as on the base | a limit off by one, or links followed without limit |
| 4 | `writeAll` and the readers still stop at the end: a write or read that returns 0 ends the loop with the same offset as the base | an endless loop on a zero return |

For each row-1 test, the handoff names the base behavior on 33d3402
(stack overflow), so the coordinator can confirm it fails there.

## Rules

- Do not loosen, delete or skip an existing test. Name each changed
  test in the handoff, with the reason.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json`, `bun.lock` or any lint config
  (`eslint*.js`).

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes.
  Where the implementer cannot run the suite, the handoff says so and
  lists the tests it wrote or changed.
- The handoff lists every file changed and why, maps each of the 19
  rows to its rewrite and test, and names any component left under
  ruling 1.
