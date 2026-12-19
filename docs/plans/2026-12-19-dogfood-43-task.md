# dogfood-43: name `tl-test` in Codex's brief only when it exists

Owner approval (2026-12-19): the coordinator's queue, item 2 ("I approve
of all of that"). Reported by Heald's coordinator as feedback item 5
(`~/Desktop/tarlatan-feedback/heald.md`, T03a on tarlatan 0.3.12), and
seen again in dogfood-42, where the Codex implementer and corrector
each reported "Full suite — unrun because `tl-test` is unavailable".

## The problem, as the code stands (6188e3a)

- `src/format/denials.ts:104-116`: the words after the protected names
  in Codex's implement and correct "Denials" section always say "run
  the check commands exactly as written and tests only through
  `tl-test`". `codexDenialsRule` (`:193`) is one constant, built once
  from `protectedNames`, and `src/format/editor-texts.ts:39-44` hands it
  to every Codex editing brief.
- `tl-test` exists for a launch only when the configuration names test
  commands: `codexWhatToDoWithTests`
  (`src/format/brief-instructions.ts:146-157`) adds the test paragraphs
  only when `tests` is present, and those paragraphs are the brief's
  only description of `tl-test` (`src/format/test-brief.ts:59-79`).
- So a target with no test commands gets a brief that sends tests to a
  runner it never describes and does not have. Heald's check commands
  include `bun run test`; its Codex briefs both allow that command and
  forbid running tests outside `tl-test`. In P-a0b Codex ran
  `bun run test` anyway; in T03a it obeyed the denial, got "command not
  found" and handed off without running its unit tests. Tarlatan's own
  configuration names no test commands either, so dogfood-42's Codex
  editor ran `bun run check` but no test (3 failures surfaced only in
  the owner's check).
- Claude's `denialsRule` (`denials.ts:74-84`) does not mention
  `tl-test`; its profile allows only the named commands.

## The task

Make the Codex editing brief's "Denials" sentence about tests depend on
whether the launch has test commands, so that it never names `tl-test`
when the brief does not describe it, and never contradicts a check
command that runs tests.

## Input domain

- A Codex implement or correct launch, with test commands configured
  (`tests` present in the brief's input) or not. Any non-empty
  `protectedNames` list, as today.
- Claude's editing briefs, and every review and task-review brief, are
  outside the change and keep their bytes.

## Rulings (settled)

1. (coordinator, 2026-12-19) With test commands, the Codex "Denials"
   text is byte-identical to today's, including its line filling.
2. (coordinator, 2026-12-19) Without test commands, the clause "run the
   check commands exactly as written and tests only through `tl-test`"
   becomes "run the check commands exactly as written, and run tests
   only through them". No other word of the rule changes, and the text
   is filled word by word into lines of at most 66 characters as today
   (`codexRuleWidth`). This stays as strict as before: no test runner
   outside the configured commands. A check command that runs tests is
   now consistent with the rule.
3. (coordinator) `codexDenialsRuleFor` takes whether test commands are
   present (or the `TestBrief | undefined` itself); `editorTexts` builds
   Codex's denials for the launch rather than using one constant. Keep
   the module and declaration limits; no ternary or `if` that builds an
   Option, Result or Effect.
4. (coordinator) Documentation in the same change: the `denials.ts`
   TSDoc, `src/format/README.md` (`:124`, `:186`), and a `CHANGELOG.md`
   "Unreleased" entry (briefs are not a compatibility surface but go in
   the changelog). Mark Heald item 5 as done in the roadmap if it is
   listed there; otherwise add one line saying dogfood-43 closed it.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a Codex implement brief and a Codex correct brief built with test commands are byte-identical to today's goldens | the with-tests text changed |
| 2 | the complete Codex implement brief built without test commands never mentions `tl-test`, and its "Denials" section has the ruling-2 sentence, asserted as the whole section text | `tl-test` still named, or only a substring asserted |
| 3 | the same for the correct brief | only implement fixed |
| 4 | without test commands, every line of the Denials section is at most 66 characters and the words equal ruling 2's in order, for the real `protectedNames` and for a longer list | a hard-coded wrapped string that breaks when the list grows |
| 5 | Claude's implement and correct briefs are byte-identical to today's, whether or not test commands are configured | Claude's text touched |
| 6 | a Codex launch through the production brief path, configured without test commands (tarlatan's own configuration shape), gets the ruling-2 sentence | the choice made only in a unit, with the launch still passing the constant |

## Rules

- Do not loosen, delete or skip an existing test. Tests that pin the
  Codex denials text with test commands stay as they are; name in the
  handoff each test you changed and why.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments, no ternaries or ifs that build an Option,
  Result or Effect.
- Do not edit `AGENTS.md`, anything under `.claude/skills/` or
  `tools/prose/`, `package.json` or `bun.lock`.

## Done when

- `bun run check` and `bun run docs` pass, and the full suite passes
  (`bun --bun vitest run --maxWorkers 2`); where the implementer cannot
  run the suite, the handoff says so and lists the tests it wrote or
  changed.
- The handoff lists every file changed and why, and which test covers
  each row.
