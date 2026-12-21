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

The 11 synchronous components recurse once per partial write or read,
path component, link, trailing line end, leading `./` prefix or
directory level. Most are self tail calls, which Bun's JavaScriptCore
runs in constant stack (the task review probed rows 1 and 2 at 200,000
iterations on Bun 1.5.0, and both returned the right result); under
another engine they would overflow. The 8 Effect components are
stack-safe under Effect's runtime. The rule cannot tell either case,
and the skill asks for the named combinator in both.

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
- Large inputs (rows 1, 2, 6, 8 to 13, 16 and 18) complete with the
  result the base gives, in time linear in the input: no copying of the
  remaining input at each step, such as `[first, ...rest]` over a long
  array.
- The four `writeAll` functions (rows 6, 10, 12, 16) call `writeSync`
  again at the same offset when it returns 0, as the base does (for
  example `src/runtime/binding-file.ts:140-152`); the two readers (rows
  8, 18) stop when a read returns 0. Both behaviors stay.
- `writeThrough` in `src/runtime/test-stdout.ts:127-131` makes its first
  write while the effect is built, not when it runs (task review F6
  probed offsets `[0]` after construction, `[0,1,2]` after one run).
  That timing stays; it goes to the roadmap as a separate question.
- The path walks allow exactly 32 links (`maximumLinks`): 32 resolve,
  33 are refused, and `resolvedTaskPath` then returns the original path
  (`src/runtime/task-path-resolution.ts:46-54`).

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
   loops. Use no loop statements, `let`, direct mutation, `throw`,
   `try` or lint-disable comments; the existing lint already bans them.
   State local to one run of an effectful loop may live in an Effect
   `Ref` made inside that run, as `src/program/check-follow.ts:102-110`
   does; no state outlives the run or is shared across runs.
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
6. (Coordinator, from task review F3.) A module whose loop calls the
   file system directly (rows 6, 8, 10, 11, 12, 16, 18) may take those
   calls as an injected seam: a function that accepts the operations,
   with the production function passing `node:fs`'s. The production
   export keeps its name, signature and behavior. Tests drive the loop
   through the seam (a write or read that moves one byte at a time, a
   deep fake directory tree). For row 11 a fake `readdirSync` and
   `lstatSync` stand in for a real deep tree, which path limits forbid.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each synchronous component in rows 1, 2, 6, 8 to 13, 16 and 18 gives the base's result on a large input of its shape, through the production function or its seam (ruling 6): `withoutLineEnds` on 200,000 trailing `\n`, `effectivePattern` on 200,000 leading `./`, a `writeAll` or reader whose write or read moves one byte at a time over 200,000 bytes, a path walk over 200,000 `.` components, a fake tree 2,000 directories deep for `looseNamesUnder` | a test that compares only the type or length of the result, or a walk that copies the remaining input at each step (the 200,000-component case then times out) |
| 2 | each Effect component in rows 3, 4, 5, 7, 14, 15, 17 and 19 has tests of its continuation, its end, its pauses or deadlines and the order of its effects, over at least three rounds; existing tests that cover this stay unchanged, and the bounded live heap of `test/program/await-heap.test.ts:116-141` still holds | a loop that stops after one round, skips a pause, misses a deadline or reorders its reads |
| 3 | both path walks resolve a chain of exactly 32 links and refuse 33, and `resolvedTaskPath` returns the original path on the refusal | a limit off by one in either direction |
| 4 | a `writeAll` whose write returns 0 and then progresses finishes with every byte written at the right offsets; a reader whose read returns 0 stops with the offset so far | a writer that stops on 0, or a reader that retries |
| 5 | `writeThrough`'s first write happens when the effect is built, as on the base, and the rest when it runs | the first write moved into the run |

Where a test is new, the handoff says what it shows on the base (33d3402),
so the coordinator can run it there.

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

## Task review

Codex task review `mxxt39jy-ogp14a` (2026-12-21), eight findings, each
checked against the tree and answered here:

- F1 (major): Bun runs self tail calls in constant stack. The problem
  section now says so, and test fact 1 asks for large-input results, not
  a base overflow.
- F2 (major): the writers retry on a zero write. The input domain keeps
  it, and test fact 4 tests it.
- F3 (major): direct file-system calls. Ruling 6 allows an injected seam.
- F4 (major): `Effect.whileLoop` needs state. Ruling 2 allows a `Ref`
  local to one run.
- F5 (major): the link limit. Test fact 3 tests 32 and 33 in both walks.
- F6 (major): `writeThrough`'s eager first write. The input domain keeps
  it, test fact 5 tests it, and the roadmap gets the question.
- F7 (major): Effect coverage and linear time. Test fact 2 and the input
  domain.
- F8 (minor): 11 synchronous and 8 Effect components. Corrected.

### Session record (mxxt8r3r-83lry5, 2026-12-21)

Enrolled in wave w2. Implementer draw b45d9c25 (p 1/2): Codex
(`gpt-6.2-sol`) implemented and Claude (Opus 5.5) ran every review.
Corrector draw 5ccbd31d: Claude. Opened on `2fc8e8a` with task ruling
T1 (settling the task review's F1 to F8). Claude cost $4.54 (reviews
$1.02, $0.84 and $0.96, corrections $1.53 and $0.19); Codex used its
plan.

- Implement (Codex): all 19 components rewritten, 3 new modules and 10
  new test files; the recursion rule reported 0 components (19 on the
  base). `tl check` `mxxubosl-bwlygq` failed only in
  `test/features/session-line.test.ts`, a property test that timed out
  at a load average of 76 to 108; it passed alone 3 of 3, and none of
  the 128 files it imports changed. The implementer outcome is recorded
  literally as a failure, with a note.
- Review 1 (Claude, whole): 2 minor and a nit. The handoff did not
  state the base result of each new test (the coordinator ran the five
  that use production exports on the base: all pass, since Bun runs the
  base's tail calls in constant stack); the Runtime README was stale;
  comments had been cut to fit the module limit. Correction 1 (Claude)
  answered all three; its three witnesses passed, `tl check`
  `mxxvkmr5-jxq9zj` passed (895 files, 7340 passed, 1 skipped), and the
  rule still reported 0.
- Review 2 (Claude, whole), the gate: 1 minor, an import order.
  Correction 2 (Claude) fixed it. `tl check` `mxxw9fr5-vhehej` failed
  three timing assertions at a load average of 110 to 166; the three
  files passed alone.
- Review 3 (Claude, whole): 1 minor, overruled and carried under the
  owner's standing round rule (below). Closed finished by the owner: 2
  built-in rounds, no grants.

The final check on `assisted` passed `bun run check` and `bun run docs`;
the suite failed only `test/lint/prose.test.ts` by its 30-second timeout
at a load average near 60, and the file passed alone in 10 seconds.

Carried from dogfood-49b1 (review 3 F1, minor):
`src/runtime/snapshot-refs.ts:21` re-exports `excludePath` and
`readExcludeDigest` from `snapshot-exclude.ts`, so
`src/program/restore-ignore-reads.ts`, `src/program/snapshot-keeping.ts`
and three test files import them from a module that does not define
them, against the Runtime README's module-layout rule.
