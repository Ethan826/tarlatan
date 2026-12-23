# dogfood-49c1: named identities for strings and fold seeds

Owner approvals (2026-12-21 and 2026-12-22): dogfood-49c turns on the
identity-value rules of skills v5.0.0 and fixes their sites ("Three
slices"), and it is enrolled in the measurement study. The coordinator
proposes two slices: this one takes empty strings and fold seeds, whose
replacements need judgment; dogfood-49c2 takes empty arrays, a
mechanical change at 304 sites. Dogfood-49d (string concatenation)
follows.

## The problem, as the code stands (9bad684)

- `.claude/skills/effect-v4/SKILL.md` ("Identity values have names") and
  `.claude/skills/effect-v4/lint/README.md` ("Bare identity values") ask
  that `""`, `[]` and a fold's bare seed be written by name.
  Tarlatan's own ESLint configuration does not enforce it.
- The seven selectors are in
  `.claude/skills/effect-v4/lint/eslint.rules.js:342-401`, inside that
  file's `buildConfig`, so they cannot be imported alone.
- The coordinator ran those selectors, with tarlatan's alias `Arr`, over
  the tree. `src/` has 404 sites in 188 of 673 files:

  | Kind | Sites | Slice |
  |---|---|---|
  | empty string as a value | 69 | this one |
  | empty string as a branch of `? :` | 12 | this one |
  | join with an empty separator | 12 | this one |
  | bare fold seed | 5 | this one |
  | comparison with an empty string | 2 | this one |
  | empty string after `??` | 0 | this one |
  | empty array | 304 | dogfood-49c2 |

  This slice's 100 sites are in 56 files. `docs/diagrams/onion.ts`,
  which the same configuration lints, has 4 more for this slice (lines
  128, 133, 142 and 222) and 1 fold seed (line 178), and 3 empty arrays
  for dogfood-49c2.
- `no-restricted-syntax` is set in several blocks of `eslint.rules.js`,
  and in ESLint's flat configuration a later block replaces the rule's
  options. A group added to `coreGroups` alone would not reach the core
  layers' canonical modules (`eslint.rules.js`, the `canonicalModules`
  block), which list their groups again.
- `eslint.rules.js` is at the 250-line limit.

## The task

Add the six string and seed selectors to tarlatan's lint for every
linted `.ts` file outside `test/`, and rewrite the sites they report.
No behavior changes: every byte tarlatan prints, writes or hashes stays
the same.

## Input domain

- The tree at the session's base. The sites are those the selectors
  report there; a count that differs from the table is reported in the
  handoff.
- Empty lists and empty strings are ordinary inputs at every site. A
  rewrite gives the same result for them as the code it replaces.
- An identity the selectors do not see (the lint README lists them:
  a `let` counter, an empty object outside a seed) is outside this task.

## Rulings (settled)

1. (Coordinator.) The selectors go in a new module,
   `eslint.rules.identities.js`, copied from the vendored file with the
   same selectors and messages, and with the module names tarlatan uses.
   It holds all seven. The configuration uses six and leaves out the
   empty-array selector, under a name that dogfood-49c2 can switch on. A
   comment names the vendored source.
2. (Coordinator.) The group applies in every block that sets
   `no-restricted-syntax` for code outside `test/`: the `**/*.ts` block,
   the core layers, the canonical modules and the CLI entry point. Test
   files stay exempt, as the lint README has it.
3. (Coordinator.) A fold seed's name must keep the fold's value on an
   empty list. `Number.ReducerSum.combineAll` gives 0 there and is right
   for sums. Two seeds are not sums, and each keeps its reduce with a
   constant named for what its 0 means, whatever the lint message
   suggests:
   - `src/format/account-fenced.ts:53`, a longest run.
     `Number.ReducerMax.combineAll` gives `-Infinity` on an empty list.
     The `Math.max` around it hides that today, so no test of the output
     would catch the change; the reviewer checks it by reading.
   - `src/format/test-command-patterns.ts:95`, the offset kept by
     `Combiner.last`, where 0 means that nothing is stripped.
4. (Coordinator.) A branch of `? :` becomes `Boolean.match` with
   `String.empty`. Both arms are functions, so a read in one arm still
   runs only when that arm is chosen
   (`src/runtime/attribute-sources.ts:126` reads a file).
5. (Coordinator.) A join with an empty separator becomes
   `String.ReducerConcat.combineAll` over the same pieces in the same
   order.
6. (Coordinator.) Effect's `String`, `Number` and `Boolean` shadow the
   globals. A file that also calls the global `String(...)` imports the
   module as `Str`, and one that calls `Boolean(...)` as `Bool`, as
   existing files do.
7. (Coordinator.) A module or declaration that would pass its size limit
   makes room by moving code to a module of its own. No comment is cut
   or shortened to fit. `src/format/account.ts` (249 lines),
   `src/format/next.ts` and `src/runtime/launch-path-resolution.ts`
   (247) and `src/features/account-walk-steps.ts` (244) are close.
8. (Coordinator.) No constant whose only purpose is to hide an empty
   string from the lint, such as `const nothing = ""`.
9. (Coordinator.) Run every shell command from the worktree root, never
   with a working directory inside `.claude/`. Claude Code creates a
   directory where its shell stands, and an extra entry in the vendored
   lint bundle fails the lint (dogfood-49b2).

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each of the six kinds, in a must-fail fixture of its own, reports `no-restricted-syntax` at severity 2 with that kind's message; an empty template literal counts as an empty string | a kind whose selector never matches, or one reported with another kind's message |
| 2 | a clean fixture passes that holds the named forms, `type Token = ""`, `count === 0`, a template with text, and a join with a real separator | selectors so broad that they ban what the README allows |
| 3 | the production configuration (`eslint.config.js`) reports a bare `""` in each kind of file ruling 2 names: a core module, a canonical module, a runtime module, the CLI entry point and `docs/diagrams/` | the group missing from one block because a later block replaced it |
| 4 | the same `""` in a file under `test/` is not reported | the exemption lost |
| 5 | the selectors in `eslint.rules.identities.js` equal those the vendored `buildConfig` produces with the same module aliases | a mistyped copy, or a vendored refresh that leaves tarlatan's copy behind |
| 6 | each sum gives its old result on an empty list: the correction limit with no grants is the built-in two, and an empty text counts as 0 bytes in `brief-budget.ts`; and a test-command pattern with nothing to strip comes back whole | a sum that starts at 1, or an offset seed that strips a character |

An existing test that already shows a fact is named in the handoff
instead of written again. Existing tests of printed output are the guard
for "no behavior changes".

## Rules

- Do not loosen, delete or skip an existing test, and change no expected
  output in one. Existing fixtures may gain an expected report where
  they already hold a bare identity (`lint-fixtures/src/domain/native-array-iterate.ts:18-19`
  and `lint-fixtures/src/runtime/recursion-ok.ts:20` hold fold seeds;
  the second is a clean control, so its seed is named instead).
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.
- Do not turn on the empty-array selector or
  `rigor/no-string-concatenation`, and do not rewrite their sites except
  on a line this slice already changes.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes.
  Where the implementer cannot run the suite, the handoff says so.
- `docs/diagrams/onion.svg` is unchanged.
- The handoff lists every file changed and why, maps each test fact to
  its test, and lists each fold seed with its value on an empty list
  before and after.
- Before the session closes, the coordinator runs the vendored selectors
  on the final tree and finds none of this slice's six kinds outside
  `test/` and `lint-fixtures/`, and `bun run recursion` still passes.
