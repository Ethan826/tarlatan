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
- Part 2: any environment value a process can hold. It never holds a NUL
  byte, so NUL is the delimiter. Only the five files named are in it.
  Other tests that read `/usr/bin/env` print variables they set
  themselves, and stay as they are.
- `git-pinned-environment.test.ts` fails with a relative `TMPDIR` today,
  before this change. That is outside this task.

## Rulings (settled)

1. (Owner, 2026-12-24.) The paragraph in `incompleteWorkInstruction` becomes exactly this, with
   these line breaks. No other byte of any brief changes.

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
5. (Coordinator.) Documentation: the sentence on the marker in the
   README, `docs/how-it-works.md` and `docs/coordinating.md` ("When a
   launch fails") each gain the rule, in one sentence. `CHANGELOG.md`
   gains an entry under "Unreleased". The two roadmap items ("Carried
   from dogfood-50") are marked done by dogfood-51.
6. (Coordinator.) This is the first task whose editors may run tests.
   Run the test files you change through `tl-test`, and give its result
   lines in the handoff. The runs with a newline in `TMPDIR` are the
   coordinator's, since the launch sets `TMPDIR`.
   Run every shell command from the worktree root.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | each of the four editing briefs, with and without test commands, holds ruling 1's paragraph exactly once, and every other byte is today's | the old paragraph left in one brief, the new one added beside it, or another byte changed |
| 2 | review and task-review briefs are byte-identical to today's | the paragraph reaching a reviewer |
| 3 | a handoff whose marker's reason is only that tests could not run is still `Unclassified` | the judging loosened along with the wording |
| 4 | with a newline in `TMPDIR`, the five files pass; with an ordinary `TMPDIR` they pass as before | a value cut at the newline |
| 5 | the five files still fail when their fault is planted: `TMPDIR` missing from git's environment, or a parent variable let through | a parser that finds nothing and compares nothing |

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

In a scratch clone of 42310ae, 2026-12-24, with a wording that differs
from ruling 1 only in its last sentence: rulings 2 to 4 made the 44
brief, marker and test-launch files pass (220 tests), and the five environment
files pass (15 tests) with an ordinary `TMPDIR` and with one that holds a
newline. Only line width failed the lint, at the filter's command. `env
-0` was not tried on Linux; CI will show it.
