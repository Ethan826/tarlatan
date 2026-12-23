# dogfood-49c2: named empty arrays

Owner approvals (2026-12-21 to 2026-12-23): dogfood-49c turns on the
identity-value rules of skills v5.0.0 and fixes their sites, in two
slices, each enrolled in the measurement study. Dogfood-49c1 (1c9b997)
took strings and fold seeds. This one takes empty arrays and finishes
49c. Dogfood-49d (string concatenation) follows.

## The problem, as the code stands (b3a72be)

- The vendored lint asks for `Arr.empty()` in place of a bare `[]`
  (`.claude/skills/effect-v4/lint/README.md`, "Bare identity values").
  Tarlatan's copy of that selector is `emptyArrayIdentity` in
  `eslint.rules.identities.js:46-50`, exported but not switched on.
- It reports 304 sites in 148 files under `src/` and 3 in
  `docs/diagrams/onion.ts`. Of those in `src/`, 159 are in `features`,
  71 in `program`, 41 in `format`, 17 in `facade`, 9 in `runtime` and 7
  in `domain`.
- The coordinator tried the change mechanically in a scratch copy: every
  reported `[]` replaced by `empty()` on the file's own name for the
  `Array` module, imported as `Arr` where the file had none. `tsc`
  passed. ESLint and the size limits then reported seven places:
  - `@typescript-eslint/no-unsafe-return`, "Unsafe return of a value of
    type `any[]`", in `src/features/codex-home-reasons.ts`,
    `src/features/codex-home.ts` and `src/features/git-home.ts`;
  - more than 250 lines in `src/domain/account.ts`,
    `src/features/findings-file-judged.ts` and
    `src/runtime/launch-path-resolution.ts`;
  - `admitStep` in `src/program/attempt-admission.ts`, 35 lines where 30
    are allowed.
  The scratch copy did not run the test suite.

## The task

Switch the seventh selector on wherever the other six are in force, and
rewrite the sites it reports. No behavior changes: every byte tarlatan
prints, writes or hashes stays the same.

## Input domain

- The tree at the session's base. The sites are those the selector
  reports there; a count that differs from the above is reported in the
  handoff.
- An array the selector does not see, such as `new Array()` or
  `Array.of()`, is outside this task.

## Rulings (settled)

1. (Coordinator.) A site changes only from `[]` to `Arr.empty()`, or to
   `empty()` on the name the file already imports the `Array` module
   under. A conditional that chooses between a list and `[]` stays a
   conditional: the lint does not ask for `Boolean.match` there, and
   142 rewritten branches would hide the change under review.
2. (Coordinator.) Where the element type is not inferred, the site names
   it, as in `Arr.empty<Refusal>()`. The three unsafe returns are fixed
   that way or by typing the function around them, never by a cast or a
   lint-disable comment. `Schema.Tuple([])` in
   `src/domain/attribute-allowance.ts:42` is an empty tuple, not a list:
   after the change the schema still accepts an empty list there and
   refuses any other, and the handoff names the test that shows it.
3. (Coordinator.) A module or declaration that would pass its size limit
   makes room by moving code to a module of its own, or by splitting the
   declaration into named steps. No comment is cut or shortened to fit.
   A new module opens with a comment that says what it holds, and its
   layer's README names it.
4. (Coordinator.) No constant whose only purpose is to hide an empty
   array from the lint. An existing named constant, such as
   `noRefusal`, keeps its name and takes `Arr.empty()` as its value.
5. (Coordinator.) `docs/dependency-intake.md` (the vendored-skills
   entry) and the header comment of `eslint.rules.recursion.js` say that
   the identity-value rules wait for dogfood-49c. Both now say that
   tarlatan enforces them through its own copy,
   `eslint.rules.identities.js`, which a parity test compares with the
   bundle. The string-concatenation rule still waits for dogfood-49d.
6. (Coordinator.) Run every shell command from the worktree root, never
   with a working directory inside `.claude/`.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a must-fail fixture of its own reports a bare `[]` as an initializer, a returned value, an argument, an object field and a branch of `? :`, each exactly once, at severity 2, with the message that names `Arr.empty()` | a selector that sees only one position, or a second report on one expression |
| 2 | a `[]` as a fold seed is still reported once, with the seed's message and not this one | two reports on one seed |
| 3 | the clean fixture passes with `Arr.empty()`, a list that is not empty, an array type and an empty destructuring pattern | a selector that bans every bracket pair |
| 4 | the production configuration holds all seven pairs, in every kind of file dogfood-49c1's test names, and none in the two exempt kinds | the seventh missing from one block |

`test/lint/identity-config.test.ts` and `lint-fixtures/src/runtime/`
hold dogfood-49c1's tests and fixtures; extend them. The clean fixture
`identities-ok.ts` holds an ordinary `[]` that was allowed until now: it
moves to the must-fail fixture. Other existing fixtures that hold a bare
`[]` gain the expected report, or are rewritten where they are clean
controls.

Existing tests of printed output are the guard for "no behavior
changes".

## Rules

- Do not loosen, delete or skip an existing test, and change no expected
  output in one, apart from the lint fixtures' expected reports.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.
- Do not turn on `rigor/no-string-concatenation`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes.
  Where the implementer cannot run the suite, the handoff says so.
- `docs/diagrams/onion.svg` is unchanged.
- The handoff gives the count of sites changed, lists every change that
  is more than `[]` to `empty()` with its reason, and maps each test
  fact to its test.
- Before the session closes, the coordinator runs all seven vendored
  selectors on the final tree and finds nothing outside `test/` and
  `lint-fixtures/`, and confirms that the rest of the change to `src/`
  is what the handoff lists.
