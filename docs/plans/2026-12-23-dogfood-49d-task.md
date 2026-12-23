# dogfood-49d: no string concatenation with +

Owner approval (2026-12-21): dogfood-49d turns on the
string-concatenation rule of skills v5.0.0 and fixes its sites, the last
of the slices that vendor v5.0.0. Dogfood-49b2, 49c1 and 49c2 have
landed.

## The problem, as the code stands (f949636)

- `.claude/skills/effect-v4/lint/concat.rule.js` holds
  `rigor/no-string-concatenation`: `+` or `+=` with a string-like
  operand is an error. Its README section, "String concatenation", gives
  the two replacements: `String.ReducerConcat.combineAll([...])`, or a
  template literal. Tarlatan vendors the rule and does not load it.
- Run alone over the tree, it makes 395 reports in `src/` and 22 in
  `docs/diagrams/onion.ts`, 417 in 88 files. A chain `a + b + c` is
  reported once for each `+`, so these are 200 joins. 64 of them hold
  only literal text, and the longest has 28 pieces. `src/format/` has
  295 of the reports: most are the text of the briefs, one line of text
  to a piece.
- The coordinator rewrote every chain mechanically in a scratch copy, as
  one `combineAll` over its pieces in order. `tsc` and ESLint passed and
  the rule reported nothing. What remained:
  - the size limits: more than 250 lines in `src/format/brief-changes.ts`,
    `src/format/brief-instructions.ts` and
    `src/format/task-review-brief.ts`; a line over 80 columns in the
    first and third and in `src/features/test-refusal-hint.ts`; and
    `removedScratch` in `src/program/test-scratch-removal.ts`, 32 lines
    where 30 are allowed;
  - `test/format/denials.test.ts:242`, which requires that
    `src/format/reviewer-denials.ts` import nothing.
  The tests of `test/format/`, `test/features/` and `test/facade/`
  otherwise gave the base's results in the same place (54 `tl-test`
  tests fail in a scratch folder on the base too), and the diagram came
  out the same.

## The task

Turn the rule on for every linted `.ts` file outside `test/`, and
rewrite the sites it reports. No behavior changes: every byte tarlatan
prints, writes, sends to a client or hashes stays the same.

## Input domain

- The tree at the session's base. The sites are those the rule reports
  there; a count that differs from the above is reported in the handoff.
- A join the rule cannot see (its README lists them: two `any`
  operands, or a type parameter without a constraint) is outside this
  task, as is any join in `test/`.

## Rulings (settled)

1. (Coordinator.) A chain becomes one `String.ReducerConcat.combineAll`
   over its pieces in the same order, not a nest of calls. A short join
   may be a template literal instead, where it fits on one line. The
   words, spaces and line ends in the pieces do not move from one piece
   to another, so that the diff shows the same text.
2. (Coordinator.) `src/format/reviewer-denials.ts` keeps no imports, so
   its texts become template literals, with a real line break where the
   text has `\n` and backticks escaped. `test/format/denials.test.ts`
   does not change.
3. (Coordinator.) A piece that is not a string keeps its present text.
   Convert it explicitly, as the lint README shows.
4. (Coordinator.) Effect's `String` shadows the global. A file that also
   calls the global `String(...)` imports the module as `Str`, as
   existing files do.
5. (Coordinator.) The rule is loaded only after `verifyBundle` has
   passed, as `eslint.rules.recursion.js` does for the recursion rule.
   ESLint refuses two different plugin objects under one name for one
   file, and both rules are named `rigor/...`, so they share one plugin
   object. The recursion rule's options, and the files it covers, stay
   as they are.
6. (Coordinator.) The rule covers the files dogfood-49c1's test names as
   enforced (a core module, a canonical module, a runtime module, the
   CLI entry points and `docs/diagrams/`), and neither exempt kind.
7. (Coordinator.) A module or declaration that would pass its size limit
   makes room by moving code to a module of its own, or by splitting the
   declaration into named steps. No comment is cut or shortened, and no
   text sent to a client is changed, to fit. A new module opens with a
   comment that says what it holds, its layer's README names it, and any
   header or README sentence that said where the code was is corrected.
   In `src/runtime/`, a moved name is imported from the module that
   defines it (`src/runtime/README.md:142`).
8. (Coordinator.) `docs/dependency-intake.md` (the vendored-skills
   entry) and the header comment of `eslint.rules.recursion.js` say that
   the rule waits for dogfood-49d. Both now say that it is on.
9. (Coordinator.) Run every shell command from the worktree root, never
   with a working directory inside `.claude/`.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a must-fail fixture reports `rigor/no-string-concatenation` at severity 2, each on its own line, for: a string on the left only, and on the right only, with the other operand of a type the rule does not know as a string; two literals; a template literal; a string enum member; a union and an intersection that hold a string; a type parameter constrained to a string; and `+=` on a string. In each case only the operand named is string-like | a rule that reads one side, or that misses a type while another string in the same expression hides the miss |
| 2 | the clean fixture passes with `combineAll`, a template literal with text, and `+` and `+=` on numbers | a rule that bans every `+` or every `+=` |
| 3 | the production configuration has the rule at severity 2 in each enforced kind of file, and off or absent in both exempt kinds; production and fixtures hold the same rule object, the vendored `concatRule`; and a `+` of two strings placed in a copy of a `src/` file is reported through the production configuration | the rule set in one block and missing from another, or a rule of the right name that does nothing |
| 4 | the recursion rule still has its severity, its options and its rule object in the production configuration for `src/`, beside this one, and is still absent for `docs/` and `test/` | one rule displacing the other in the shared plugin, or the recursion rule spread to more files |
| 5 | the configuration module imports `concat.rule.js` only by a dynamic `import()` that comes after the call of `verifyBundle`, and has no static import of it | the rule's module run before it is verified |

Extend `test/lint/identity-config.test.ts`, `recursion-config.test.ts`
and the fixtures where they already hold the case.
`lint-fixtures/src/runtime/identities-ok.ts` holds a `+` of two strings
that was allowed until now: it moves to the must-fail fixture. Other
existing fixtures that join strings gain the expected report, or are
rewritten where they are clean controls. `test/lint/fixtures.test.ts:111-119`
and `:164-170` compare identity reports only, by rule id, so this rule's
reports need entries of their own, compared as exactly.
`test/lint/recursion-config.test.ts:163-190` has the checks of the rule
object and the production probe that facts 3 and 4 extend.
`test/lint/recursion-audit.test.ts:43-55` writes a configuration that
calls `recursionConfig(root)`: keep that call working. `restrict-plus-operands`
may report the same expressions in fact 1's fixture; expect those
reports too.

Existing tests of the briefs and the printed output are the guard for
"no behavior changes".

## Rules

- Do not loosen, delete or skip an existing test, and change no expected
  output in one, apart from the lint fixtures' expected reports.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes.
  Where the implementer cannot run the suite, the handoff says so.
- `docs/diagrams/onion.svg` is unchanged.
- The handoff gives the count of joins changed, lists every change that
  is more than ruling 1's rewrite with its reason, and maps each test
  fact to its test.
- Before the session closes, on the final tree, the coordinator:
  - runs the vendored rule over `src/` and `docs/` and finds nothing;
  - compares the text of every string expression in `src/` and `docs/`
    with the base's, exported or not: each join, `combineAll` and
    template is folded to its literal text and the source of its
    expressions, in order. Every difference is explained, by the handoff
    or by reading;
  - runs `bun run recursion` with the owner's approvals manifest, and it
    passes;
  - adds a line that prints a marker to the vendored `concat.rule.js` in
    a disposable copy: `bun run lint` fails there with
    `bundle-digest-mismatch`, and the marker is not printed.

## Task review

Codex task review `my0lpzyx-y1mly6` (2026-12-23), four findings, each
checked against the tree and answered here:

- F1 (major): operand types hidden by each other. Test facts 1 and 2.
- F2 (major): a rule of the right name that does nothing, and the
  recursion rule's scope. Test facts 3 and 4.
- F3 (major): a comment-only tamper cannot show the import order. Test
  fact 5 and the coordinator's tamper run, which now prints a marker.
- F4 (minor): text built at run time. The coordinator's comparison now
  covers every string expression, not only exported constants.

### Session record (my0lvl1x-ikgtym, 2026-12-23)

Enrolled in wave w2. Implementer draw 72399f0d (p 1/2): Claude (Opus
5.5) implemented and Codex (`gpt-6.2-sol`) ran the review. No correction
was needed, so no corrector was drawn. Opened on `365fec2` with task
ruling T1 (settling the task review's F1 to F4). Claude cost $17.17 (the
implementation); Codex used its plan.

- Implement (Claude): 200 joins. 188 became one `combineAll` each and 12
  became template literals, 6 of them in `reviewer-denials.ts`, which
  keeps no imports (ruling 2). `brief-changes-words.ts`,
  `brief-what-to-do.ts` and `task-review-read-scope.ts` were split out
  for the size limit, and two helpers for line width and declaration
  length. Both vendored rules now sit in one `rigor` plugin object
  (ruling 5). `tl check` `my0n5rr4-8mu7q3` passed (900 files, 7394
  passed, 1 skipped). The implementer outcome is a success.
- Review 1 (Codex, whole), the gate: no findings. Closed finished with
  the owner's OK: no corrections, no grants.

On the final tree `c5ff39e4` the coordinator:

- ran the vendored rule over `src/` and `docs/`: nothing (417 reports on
  the base);
- compared the text of every string expression with the base's: 3671 of
  3674 unchanged, and the other three, restructured for the size limits,
  read against the base and found the same;
- added a line that prints a marker to `concat.rule.js` in a disposable
  copy: `bun run lint` failed with `bundle-digest-mismatch`, and the
  marker was not printed.

This finishes dogfood-49, the move to skills v5.0.0.

The final check on `assisted` passed: `bun run check`, `bun run docs`,
`bun run recursion` and the suite (900 files, 7394 passed, 1 skipped).
The slice commit's tree is the reviewed tree.
