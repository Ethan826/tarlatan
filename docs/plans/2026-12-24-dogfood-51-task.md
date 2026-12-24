# dogfood-51: tests an editor cannot run are not unfinished work

Owner approval (2026-12-24): the wording in ruling 1, and running this
task through the gate review, enrolled in the measurement study. It takes
the two items the roadmap carries from dogfood-50.

## The problem, as the code stands (42310ae)

- The editing briefs say when to write `Work incomplete: <reason>`
  (`src/format/brief-instructions.ts:14-18`, dogfood-45): "If you stop
  before the task is done". They do not say what to do when the edits are
  done but the session may not run the tests. In dogfood-50, Codex
  finished all three corrections, saw `bun run check` and `bun run docs`
  pass, and wrote `Work incomplete: This session allowed only ...` (op
  `my0zbesb-6qfivv`). The attempt became `Unclassified`, and the
  correction was launched again. Other editors under the same limit left
  the marker out, so the wording is read two ways.
- Five test files read an environment printed by `/usr/bin/env` and split
  it on newlines. A value that contains a newline is cut short. With
  `TMPDIR` set to a directory whose name holds a newline, six of their
  tests fail although git got the full value:
  - `test/runtime/git-temporary-directory-real.test.ts` (2);
  - `test/runtime/git-pinned-environment.test.ts` (1);
  - `test/runtime/git.test.ts` (1);
  - `test/program/git-coverage-environment.test.ts` (1);
  - `test/program/git-temporary-directory-entry.test.ts` (1).

## The task

1. Say in the editing briefs that a check or test the editor cannot run
   does not by itself make the work incomplete.
2. Make those five test files read each variable whole.

## Input domain

- Part 1: the implement and correct briefs, for Claude and for Codex,
  with and without test commands. Reviewer and task-review briefs are
  outside it. So is how the marker is found and judged
  (`review-incomplete.ts`, `role-verdict.ts`, `step-outcome.ts`): a
  handoff that holds the marker is still `Unclassified`, whatever its
  reason.
- Part 2: any environment value that is valid UTF-8, a newline included.
  A value never holds a NUL byte, so NUL is the delimiter. The tests'
  readers decode text, so values that are not UTF-8 are outside it. Only the five files named are in it.
  Other tests that read `/usr/bin/env` print variables they set
  themselves, and stay as they are.
- `git-pinned-environment.test.ts` fails with a relative `TMPDIR` today,
  before this change. That is outside this task.

## Rulings (settled)

1. (Owner, 2026-12-24.) The paragraph in `incompleteWorkInstruction`
   becomes exactly this, with these line breaks. No other wording of any
   brief changes. The paragraph is 276 bytes longer and counts toward the
   existing brief limits (131071 bytes; the largest brief in tarlatan's
   log so far is 64191). A correction brief that was within 276 bytes of
   a limit may now show a patch as a pointer or be refused as today's
   rules say. Those rules do not change.

   ```text
   If you stop before the task is done, write the line
   `Work incomplete: <reason>` on its own line, outside any code block or
   quote, then say what you finished and what stopped you. Do not write it
   only because you may not run a check or a test here, or because the
   sandbox keeps one from working: finish the rest, and list in the handoff
   what you did not run. If one ran and failed, or you cannot go on without
   its output, the first sentence still applies.
   ```

2. (Coordinator.) The expected text in the tests changes in one place,
   `test/format/work-incomplete-brief.ts`, written out by hand there and
   not imported from `src/`. Every test that pins a brief takes it from
   that file. Stored historical fixtures are not edited.
3. (Coordinator.) The five test files print the environment with
   `/usr/bin/env -0` and split it on NUL. Each comparison stays as exact
   as it is now, and no expected value changes.
4. (Coordinator.) In `git-coverage-environment.test.ts` git runs the
   smudge filter directly while it is one word, and through a shell once
   it has arguments. The shell adds `PWD`, which differs between the two
   worktrees. Drop what the shell adds with `-u PWD -u SHLVL -u _`, as
   `envScript` in `test/runtime/git.test.ts` does for the first two, and
   say in the comment that a leak of those three cannot be seen there.
5. (Coordinator.) Documentation: beside the marker in the README,
   `docs/how-it-works.md` and `docs/coordinating.md` ("When a launch
   fails"), add this sentence, wrapped as each file wraps: "An editor that
   finished its edits but could not run a check or a test says so in the
   handoff and does not write the marker." The wording is given, so the
   README edit needs no humanizer pass. `CHANGELOG.md`
   gains an entry under "Unreleased". The two roadmap items ("Carried
   from dogfood-50") are marked done by dogfood-51.
6. (Coordinator.) This is the first task whose editors may run tests:
   the `unit` test command of dogfood-50's ruling 6 is in tarlatan's
   configuration (owner, 2026-12-23), with the check commands `bun run
   check` and `bun run docs`. Through `tl-test`, run the test files you
   change and the ones that pin the briefs, at most 20 files a run, and
   give the result lines in the handoff. The ones that pin the briefs, in
   `test/format/`: `brief.test.ts`, `brief-correct.test.ts`,
   `brief-review.test.ts`, `codex-editing-briefs.test.ts`,
   `denials.test.ts`, `review-tmpdir-briefs.test.ts` and
   `task-review-claude-brief.test.ts`; and in `test/program/`:
   `window-briefs-baseline.test.ts`, `test-launch-no-commands.test.ts`,
   `test-brief-launch-pass-as.test.ts` and
   `work-incomplete-event-baseline.test.ts`. The runs with a newline in `TMPDIR` are the
   coordinator's, since the launch sets `TMPDIR`.
   Run every shell command from the worktree root.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each of the four editing briefs, with and without test commands, holds ruling 1's paragraph exactly once, and every other byte is today's | the old paragraph left in one brief, the new one added beside it, or another byte changed |
| 2 | review and task-review briefs are byte-identical to today's | the paragraph reaching a reviewer |
| 3 | a handoff whose marker's reason is only that tests could not run is still `Unclassified` | the judging loosened along with the wording |
| 4 | with a newline in `TMPDIR`, the five files pass; with an ordinary `TMPDIR` they pass as before | a value cut at the newline |
| 5 | each of the five files fails at the named assertion when its fault, in the table below, is planted | a parser that finds nothing and compares nothing, or a setup error taken for a failed assertion |

Fact 5's faults, each planted alone in a disposable copy:

| Test file | Fault | Assertion that must fail |
|---|---|---|
| `git-temporary-directory-real.test.ts` | `cleanGitEnvironmentIn` leaves `TMPDIR` out | the `TMPDIR` entries, in both tests |
| `git-coverage-environment.test.ts` | the same | the `TMPDIR` entries |
| `git-temporary-directory-entry.test.ts` | the same | the planted `TMPDIR` is present |
| `git-temporary-directory-entry.test.ts` | `cleanGitEnvironmentIn` passes `TARLATAN_PARENT_ONLY` on | no planted value is present |
| `git-pinned-environment.test.ts` | the same | no parent-only variable |
| `git.test.ts` | `startGit`'s `spawn` adds a variable | the exact environment |

Existing tests cover facts 1 and 2 once ruling 2's text changes. Fact 3
needs a case beside those in `test/program/work-incomplete.test.ts` or
its neighbors. The coordinator runs facts 4 and 5 apart from the suite.

## Rules

- Do not loosen, delete or skip an existing test.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, no lint-disable comments.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files
  pass through `tl-test`, or the handoff says which could not run there
  and why. The coordinator runs the full suite.
- The handoff lists every file changed and why, and maps each test fact
  to its test.
- On the final tree, before the gate review, the coordinator runs and
  records facts 4 and 5.

## What the coordinator tried

In a scratch clone of 42310ae, 2026-12-24: with rulings 1 to 4 applied,
`test/format` and the program tests that pin the briefs pass, and so do
the five environment files, with an ordinary `TMPDIR` and with one that
holds a newline. All six of fact 5's faults fail at the assertion the
table names. The only lint report was the width of the smudge filter's
line. `env -0` was not tried on Linux; CI will show it.

## Task review

Codex task review `my1uglkz-juzbsz` (2026-12-24), six findings, each
checked against the tree and answered here:

- F1 (major): no fault or assertion named for each probe. The second
  table under "Tests" names them; the coordinator ran all six.
- F2 (minor): the longer paragraph counts toward the brief limits. Ruling
  1 says so. The wording and the limits are unchanged.
- F3 (minor): values that are not UTF-8. They are outside the domain.
- F4 (minor): launch preparation. Ruling 6 names the configuration, which
  the coordinator confirmed. Whether `env -0` runs in the sandbox shows in
  the editor's own test runs.
- F5 (minor): the goldens that use the shared text. Ruling 6 lists them.
- F6 (minor): the humanizer skill is not in the worktree. Ruling 5 gives
  the sentence.

### Session record (my1uuxy3-p02hu1, 2026-12-24)

Outside the measurement study: the draw was refused because wave w2's
implementer cap was already reached. The owner opted the task out and
chose the normal schedule. That replaces "enrolled in the measurement
study" at the top. Claude implemented and Codex (`gpt-6.2-sol`) reviewed.
Opened on `1c11d21` with task ruling T1 (settling the task review's F1 to
F6). Claude cost $0.97 (the implementation); Codex used its plan.

- Implement (Claude): rulings 1 to 5 as written, with a new test file for
  fact 3, `test/program/work-incomplete-untested.test.ts`. This was the
  first launch whose editor could run tarlatan's tests: 18 files in two
  `tl-test` runs, both passed.
- `tl check` `my1v4h93-2q99st` passed (904 files, 7402 passed, 1
  skipped).
- Review 1 (Codex, whole), the gate: no findings. Closed finished with
  the owner's OK: no corrections, no grants.

On the final tree `132cd8ac` the coordinator:

- ran the five environment files with a newline in `TMPDIR` and with an
  ordinary one: 15 tests passed in each run (fact 4);
- planted each of fact 5's six faults alone in a disposable copy: each
  failed at the assertion the table names, and none in setup.

The final check on `assisted` passed: `bun run check`, `bun run docs`,
`bun run recursion` and the suite (904 files, 7402 passed, 1 skipped).
The slice commit's tree is the reviewed tree.
