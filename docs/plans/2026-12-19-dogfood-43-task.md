# dogfood-43b: name `tl-test` in Codex's brief only when it exists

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
whether the launch has test commands, so that the instructions tarlatan
writes never name `tl-test` when the brief does not describe it, and,
for a launch without test commands, never contradict a check command
that runs tests. A launch with test commands keeps today's text and
policy (ruling 1), even when a check command also runs tests; changing
that mixed case is outside this task.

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
   (`codexRuleWidth`), for any protected-name list whose words fit that
   filling as today. This stays as strict as before: no test runner
   outside the configured commands, so in tarlatan's own configuration
   (check commands `bun run docs` and `bun run check`, no test commands)
   the editor still cannot run the suite; the owner's check runs it
   after each step. A check command that runs tests, as in Heald's
   configuration, is now consistent with the rule.
3. (coordinator) `codexDenialsRuleFor` takes whether test commands are
   present (or the `TestBrief | undefined` itself); `editorTexts` builds
   Codex's denials for the launch rather than using one constant. Keep
   the module and declaration limits; no ternary or `if` that builds an
   Option, Result or Effect.
4. (coordinator) Documentation in the same change: the `denials.ts`
   TSDoc, `src/format/README.md` (`:124`, `:186`), `docs/how-it-works.md`
   (`:215`, "tests only through `tl-test`"), an amendment note in
   `docs/plans/2026-12-07-codex-editing-design.md` beside the quoted rule
   (`:391`) naming dogfood-43b and ruling 2, and a `CHANGELOG.md`
   "Unreleased" entry (briefs are not a compatibility surface but go in
   the changelog). In the roadmap, the `tl codex probe` heading (`:1158`)
   and its mention at `:992` say the probe is renumbered dogfood-44
   (2026-12-19); add one line that dogfood-43b closed Heald item 5.
5. (coordinator, task review F6) The historical v0.3.6 Codex correction
   golden in `test/program/window-briefs-baseline.test.ts` has no test
   commands and pins the old Denials text. Keep the stored golden
   unchanged; at comparison time substitute the old Denials text with the
   ruling-2 text, specified independently in the test (not read from the
   code under test), and assert the exact number of occurrences replaced,
   as `expectedBrief` already does for dogfood-39 ruling 5.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | a Codex implement brief and a Codex correct brief built with test commands are byte-identical to today's goldens | the with-tests text changed |
| 2 | the complete Codex implement brief built without test commands, with a check command that runs tests (as Heald's `bun run test`), has a "Denials" section equal to an expected text written out in the test (not built by the code under test), and the instructions tarlatan writes never mention `tl-test` (verbatim task text may) | `tl-test` still named, only a substring asserted, or an expectation derived from the implementation |
| 3 | the same for the correct brief | only implement fixed |
| 4 | without test commands, the Denials words equal ruling 2's in order and the lines are filled greedily to at most 66 characters, for the real `protectedNames` and for a longer list, each line as long as the next word allows | a hard-coded wrapped string that breaks when the list grows, or filling that is not greedy |
| 5 | Claude's implement and correct briefs are byte-identical to today's, whether or not test commands are configured | Claude's text touched |
| 6 | a Codex implement launch and a Codex correct launch through the production paths (`src/program/implement.ts`, `src/program/correct-brief.ts`), configured without test commands (tarlatan's own configuration shape), each publish a brief whose Denials section has the ruling-2 sentence, asserted on the captured brief | the choice made only in a unit, or only one path fixed |
| 7 | the v0.3.6 Codex correction baseline still matches after ruling 5's substitution, with the occurrence count asserted | the stored golden edited, or the substitution matching zero or many places |

## Rules

- Do not loosen, delete or skip an existing test. Tests that pin the
  Codex denials text with test commands stay as they are. Expected to
  be touched, each named in the handoff with why: the no-tests cases in
  `test/format/codex-brief-texts.test.ts`,
  `test/format/codex-denials-agents.test.ts`,
  `test/format/codex-editing-briefs.test.ts`,
  `test/program/codex-editing-launch.test.ts` and
  `test/program/codex-editing-departure.test.ts` move to the ruling-2
  text; their with-tests expectations stay exact.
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

## Task review

Codex task review `mxuocetu-p2duuu` (2026-12-19, at d969e9c) requested
changes with seven findings, each checked against the code. F1 (who
runs the suite): ruling 2 now says the editor still cannot run it in
tarlatan and the owner's check does. F2 (the mixed case): the task
limits its promise to launches without test commands. F3: ruling 4
lists `docs/how-it-works.md`, the design's amendment note and the
roadmap's renumbering (the probe held the name dogfood-43, so this task
is dogfood-43b). F4: rows 2, 3, 4 and 6 strengthened. F5: the absence
requirement covers generated instructions only, and the wrapping
promise covers lists that fit today's filling. F6: ruling 5 and row 7.
F7: the Rules list the tests expected to change.

### Session record (mxuoqkpx-tdlcbq, 2026-12-19)

Tarlatan's first live-drawn session (wave w1, period 2, p 1/2) and its
first with the `checks` block, so `tl check` replaced the coordinator's
`check.sh` between steps. Opened on `1423617` with task rulings T1 to
T7. Implementer draw `46605711` (anchored, count 17): Codex
(`gpt-6.2-sol`) implemented, Claude (Opus 5.5) ran every review.
Corrector draw `fca25366`: Claude, which also reviewed its own
correction (`self_review`). Claude cost $1.30 (reviews $0.37 and $0.49,
correction $0.44); Codex used its plan.

- Implement (Codex): `bun run check` and `bun run docs` passed in its
  sandbox; it could not run the suite (no test commands, the gap this
  task rewords). `tl check` 1: 3 of 7247 failed, three stale
  expectations. Live outcome: committed, required [check, docs, suite]
  [true, true, false], success false (`54783b28`).
- Review 1 (Claude, whole): 2 major, 2 minor (the stale tests and the
  handoff). Before the corrector draw the coordinator froze the incoming
  tree `c7615c1f`, the packet, a witness script that runs the three
  failing tests by exact name (each matched its test and failed there),
  and the round allowance (`~/Desktop/tarlatan-runs/dogfood-43/`).
- Correction 1 (Claude): fixed the three tests' expected sides without
  loosening them. All three witnesses pass on `921f2762`. `tl check` 2
  and 3 on that tree: only `session-current-tree-property` failed, a
  pre-existing intermittent test outside the task (2 of 6 failures run
  alone on `main`, 0 of 6 on the session's tree). Corrector outcome
  recorded literally: required [true, true, true], regression [check,
  docs, suite] [true, true, false], success false (`753fb471`), with a
  note naming the flaky test.
- Review 2 (Claude, whole): 2 nits (a stale test header comment and a
  shortened TSDoc sentence), overruled under the standing rule that a
  nit never earns a round, and fixed by the coordinator at landing.
  Review 2 stood as the gate. Closed finished by the owner: 1 built-in
  round, no grants.

A coordinator error: the task-review revisions to this file were left
uncommitted (a rename commit staged only the rename), so git held the
pre-review text from `72e6070` until this record. The session's copy,
the draw's task ID and the task rulings all used the revised text
(SHA-256 `022e4947...`), which this commit records.
