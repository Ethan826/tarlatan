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
| 1 | a must-fail fixture reports `rigor/no-string-concatenation` at severity 2 for two literals, a string variable with a literal, a template literal with a string, a string enum member with a string, and `+=` on a string | a rule that sees only literals, or only `+` |
| 2 | the clean fixture passes with `combineAll`, a template literal with text, and a sum of two numbers | a rule that bans every `+` |
| 3 | the production configuration has the rule at severity 2 in each enforced kind of file, and off or absent in both exempt kinds | the rule set in one block and missing from another |
| 4 | the recursion rule still has its severity and its options in the production configuration, beside this one | one rule displacing the other in the shared plugin |
| 5 | a changed vendored `concat.rule.js` stops the lint before the rule is loaded | the rule loaded from an unverified file |

Extend `test/lint/identity-config.test.ts`, `recursion-config.test.ts`
and the fixtures where they already hold the case.
`lint-fixtures/src/runtime/identities-ok.ts` holds a `+` of two strings
that was allowed until now: it moves to the must-fail fixture. Other
existing fixtures that join strings gain the expected report, or are
rewritten where they are clean controls. For fact 5, a test may show
that the verification comes first; the coordinator's tamper run shows
the lint failing, since no editor may change a file under `.claude/`.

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
  - compares every exported string constant in `src/` with the base's,
    byte for byte;
  - runs `bun run recursion` with the owner's approvals manifest, and it
    passes;
  - adds a comment line to the vendored `concat.rule.js` in a disposable
    copy, and `bun run lint` fails there with `bundle-digest-mismatch`.
