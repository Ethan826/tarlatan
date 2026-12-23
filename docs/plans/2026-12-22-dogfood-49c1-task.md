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
| 1 | each of the six kinds, in a must-fail fixture of its own, reports `no-restricted-syntax` at severity 2 with that kind's message, and exactly one identity report per offending expression; an empty template literal counts as an empty string | a kind whose selector never matches, one reported with another kind's message, or two selectors reporting one expression |
| 2 | a clean fixture passes that holds the named forms, `type Token = ""`, an empty-string key in an interface, `count === 0`, a template with text, a join with a real separator, an ordinary `[]` and a `+` of two strings | selectors so broad that they ban what the README allows, or a rule of dogfood-49c2 or 49d switched on early |
| 3 | in the production configuration (`eslint.config.js`), all six kinds are in force in each kind of file ruling 2 names: a core module, a canonical module, a runtime module, the CLI entry point and `docs/diagrams/` | a later block that keeps the general empty-string selector and loses another, or loses the whole group |
| 4 | none of the six is in force for an ordinary file under `test/`, nor for the lock-child entry point, which has a block of its own (`eslint.rules.js`, `lockChildEntrypoint`) | the exemption lost in one of the two |
| 5 | all seven selector and message pairs in `eslint.rules.identities.js` equal those the vendored `buildConfig` produces with the same module aliases; the test calls `verifyBundle` before it imports the vendored file, in the order of `eslint.rules.recursion.js:16-25` | a mistyped copy, a vendored refresh that leaves tarlatan's copy behind, or an unverified file run by the test |
| 6 | each fold gives its old result on an empty list: the correction limit with no grants is the built-in two; an empty text counts as 0 bytes; a brief with no candidates, exactly at the byte limit, is accepted (`src/format/brief-budget.ts:128`); and a test-command pattern with nothing to strip comes back whole | a sum that starts at 1, or an offset seed that strips a character |

An existing test that already shows a fact is named in the handoff
instead of written again. Existing tests of printed output are the guard
for "no behavior changes". The task review found these: for fact 6,
`test/features/command-rounds-correction-limit.test.ts:24` (no grants)
and `test/format/test-commands.test.ts:109-111` (nothing to strip); for
ruling 4's file read, `test/program/attribute-startup.test.ts:71-79`;
and for the diagram, `test/docs/onion.test.ts:15-17`.

The fixture matcher (`test/lint/fixture-reports.ts:43-53`) passes when
the expected report is present and ignores others, so fact 1's "exactly
one" needs an assertion of its own. Every new fixture must be in the
manifest (`test/lint/fixtures.test.ts:120-126`). A test that imports
`buildConfig` in TypeScript needs a declaration
(`test/docs/raw.d.ts:9-12` has the existing ones).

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

## Task review

Codex task review `mxzm0o1i-v4ldq5` (2026-12-22), four findings, each
checked against the tree and answered here:

- F1 (major): the candidate-size sum. Test fact 6 adds a brief with no
  candidates at the exact byte limit.
- F2 (major): overlapping reports and the slice's boundary. Test facts 1
  and 2, and the note on the fixture matcher.
- F3 (major): one selector probed out of six. Test facts 3 and 4 now
  check all six, and the lock-child entry point.
- F4 (minor): the parity test runs vendored code. Test fact 5 orders the
  verification first and compares all seven pairs.

### Session record (mxzm4omk-hdwj9g, 2026-12-22 to 2026-12-23)

Enrolled in wave w2. Implementer draw 589ac9e3 (p 1/2): Codex
(`gpt-6.2-sol`) implemented and Claude (Opus 5.5) ran every review.
Corrector draw 9e5b0d2f: Codex. Opened on `b81acb0` with task ruling T1
(settling the task review's F1 to F4). Claude cost $1.85 (the reviews,
$1.06 and $0.80); Codex used its plan.

- Implement (Codex): 100 sites in 56 source files and 5 in
  `docs/diagrams/onion.ts`. The three sums became `Number.ReducerSum`;
  the two other seeds kept their reduce with a named constant (ruling
  3). `next-command-words.ts` and `account-transition.ts` were split out
  for the size limit. `tl check` `mxzmkd5x-kiwqhq` passed (899 files,
  7370 passed, 1 skipped). The implementer outcome is a success.
- Review 1 (Claude, whole): 1 minor and 2 nits. The two new modules had
  no opening comment and the Format README did not name them; `nameOf`
  in `test-command-shape.ts` had gained an `undefined`; and a wildcard
  type declaration gave tarlatan's `buildConfig` the vendored signature.
  Correction 1 (Codex) fixed all three, and its three witnesses passed.
  `tl check` `mxzn2rim-3ley5h` passed with the same counts. The
  corrector outcome is a success.
- Review 2 (Claude, whole), the gate: no findings. Closed finished with
  the owner's OK: 1 built-in round of 2, no grants.

On the final tree `2d333215`, the coordinator's scan with the vendored
selectors found none of the six string and seed kinds in `src/` or
`docs/`. The empty arrays are unchanged for dogfood-49c2: 304 in `src/`
and 3 in `docs/diagrams/onion.ts`.

The final check on `assisted` passed: `bun run check`, `bun run docs`,
`bun run recursion` and the suite (899 files, 7370 passed, 1 skipped).
The slice commit's tree is the reviewed tree.
