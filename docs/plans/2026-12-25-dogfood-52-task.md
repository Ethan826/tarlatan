# dogfood-52: two ways an editor's sandbox loses a launch

Owner approval (2026-12-25): the words in ruling 3, and running this
task on the normal schedule through the gate review. It is outside the
measurement study, whose draws are finished.

## The problem, as the code stands (5b7029b)

- **zsh here-documents fail for a Codex editor.** zsh writes a
  here-document to a file under `TMPPREFIX`, `/tmp/zsh` by default, and
  ignores `TMPDIR`. A Codex editing launch sets `TMPDIR`, `TMP` and `TEMP`
  only, in two places: the launch's environment
  (`temporaryEnvironment`, `src/program/codex-editing-launch.ts:101-104`)
  and the profile's `[shell_environment_policy.set]`
  (`src/format/codex-editing-config.ts:122-128`). The sandbox refuses
  `/tmp`. Pinnule lost an implement to it on 2026-12-21 (op
  `mxxh59q2-if7aef`). Codex review launches have set `TMPPREFIX` since
  dogfood-33 (`src/features/review-temporary-environment.ts:38`).
- **Claude Code leaves an empty `.claude/.cc-writes/` in its shell's
  working directory.** In dogfood-49b2 the shell stood inside the vendored
  lint bundle, whose verifier refuses an extra entry. The check failed,
  the editor could not delete the directory, and the implement was lost
  ($5.79). Since then a ruling in each session has said to run shell
  commands from the worktree root.

## The task

1. Set `TMPPREFIX` for a Codex editing launch, as a review launch does.
2. Say in Claude's editing briefs to run each command from the working
   directory itself.

## Input domain

- Part 1: every Codex implement and correct launch, with and without test
  commands. Claude's launches and all review launches stay as they are.
- Part 2: Claude's implement and correct briefs. Codex's briefs stay as
  they are, since nothing of the kind was seen there. The sentence is
  advice: tarlatan does not detect or remove a `.cc-writes` directory.

## Rulings (settled)

1. (Coordinator.) `TMPPREFIX` is `<tmpDir>/zsh`, where `tmpDir` is the
   launch's temporary directory. Use `zshPrefixVariable` and
   `zshPrefixName` from `src/domain/review-temporary.ts`. Both places set
   it: the launch's environment, and the profile's
   `[shell_environment_policy.set]`, on its own line after `TEMP`.
   `temporaryVariables` keeps its three names, since each of those is the
   directory itself. No other variable is added.
2. (Coordinator.) That module's header says it is the reviewer's. Correct
   it to say that an editing launch takes the zsh prefix from it. Rename
   and move nothing.
3. (Owner, 2026-12-25; the wrapping is the coordinator's.) `denialsRule`
   (`src/format/denials.ts`) gains one sentence, "Run each one from the
   working directory itself, never from a directory inside it: the shell
   leaves a scratch directory where it stands, and a check can fail on
   it.", after its first. The whole text becomes exactly this, with these
   line breaks and no newline at the end:

   ```text
   Bash runs only the commands named above. Run each one from the working
   directory itself, never from a directory inside it: the shell leaves a
   scratch directory where it stands, and a check can fail on it. Read
   and edit files inside the working directory with the Read, Edit and
   Write tools: when Bash refuses such a read or edit, use those tools
   instead. When the effect itself is refused (a path outside the working
   directory, a protected path, the purpose of a refused command such as
   `git commit`), quote the denial in your handoff and stop. A warning
   that a tool could not write a temporary or cache file, when the
   command still ran and printed its result, is not a denial: note it and
   continue. Do not delete files: list each file to delete in your
   handoff, and the coordinator deletes it.
   ```

   No other word of any brief changes. The longer text counts toward the
   existing brief limits, whose rules do not change.
4. (Coordinator.) Stored historical fixtures are not edited. Where a test
   compares a brief with one, the new sentence is added to the expected
   text at comparison time from one place in `test/format/`, written out
   by hand and asserted to be added exactly once, as
   `test/format/work-incomplete-brief.ts` does.
5. (Coordinator.) Documentation: the Format README on
   `codex-editing-config.ts` and on the "Denials" section, the Program
   README and `docs/how-it-works.md` where they list what a Codex editing
   launch's environment holds, the doc comments and test headers that list
   the three variables for an editing launch, and a `CHANGELOG.md` entry
   under a new "Unreleased" heading. On the roadmap, mark the
   `.cc-writes` candidate done by dogfood-52.
6. (Coordinator.) Run the test files you change, and the ones that pin
   the briefs, through `tl-test`, and give its result lines in the
   handoff. Run every shell command from the worktree root.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | for a Codex implement and a Codex correct, each with and without test commands, the launch's whole environment equals today's plus `TMPPREFIX` set to `<TMPDIR>/zsh` | the variable missing from one of the four, set to the directory itself, or another variable added |
| 2 | the `config.toml` published for that same launch sets `TMPDIR` and `TMPPREFIX` to that launch's own values, and the rendered profile is otherwise today's, with `TMPPREFIX` right after `TEMP` | only one of the two places changed, a profile that names the stand-in or another launch's directory, or a line moved |
| 3 | with another `TMPPREFIX` planted in tarlatan's own environment, the launched client gets the launch's value | the inherited one winning after the merge |
| 4 | with `TMPPREFIX` planted, Claude's editing launches still pass the inherited value on, and Codex's session and task reviews still set their own | a value added, changed or removed outside part 1 |
| 5 | Claude's implement and correct briefs, with and without test commands, equal today's with the "Denials" text of ruling 3, as whole texts | the sentence missing or repeated, or one byte changed elsewhere |
| 6 | Codex's editing briefs, and both clients' session and task review briefs, are byte-identical to today's | one byte changed in any of them |

Facts 4 to 6 hold today or follow from existing whole-text goldens. Use
those tests where they already reject the counterexample, and say in the
handoff which they are. `test/format/codex-editing-config-temp.test.ts`
would still pass unchanged, since its text ends after `TEMP`: make it
expect `TMPPREFIX` next.

## Rules

- Do not loosen, delete or skip an existing test. Expected output changes
  only as rulings 1 and 3 say.
- House style (AGENTS.md): readable-functional-code and effect-v4,
  module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, or anything under
  `.claude/` or `tools/prose/`.

## Done when

- `bun run check` and `bun run docs` pass, and the test files of ruling 6
  pass through `tl-test`, or the handoff says which could not run there
  and why. The coordinator runs the full suite.
- The handoff lists every file changed and why, and maps each test fact
  to its test.
- Before the gate review, the coordinator runs a zsh here-document in
  Codex's sandbox (`codex sandbox`, no model) with the profile the final
  tree renders, and records that it prints its text.

## What the coordinator tried

In a scratch copy of 5b7029b, 2026-12-25, with tarlatan's own editing
profile and codex-cli 0.174.0:

- a zsh here-document fails today with "can't create temp file for here
  document: operation not permitted";
- with `TMPPREFIX` in the environment it prints its text, under `zsh -c`
  and under `zsh -lc`, and leaves no file behind;
- a bash here-document works today.

With both parts written there, with a shorter sentence than ruling 3's,
the tests that failed were the ones that pin the profile or Claude's
editing briefs: `brief.test.ts`, `brief-correct.test.ts`,
`codex-editing-briefs.test.ts`, `codex-editing-config.test.ts` and
`denials.test.ts` in `test/format/`; and `test-brief-launch-pass-as`,
`test-launch-no-commands`, `window-briefs-baseline` and
`work-incomplete-event-baseline` in `test/program/`.

## Not in this task

The three small items carried from dogfood-49b1 and 49b2 stay on the
roadmap. The prototype showed that the `spawnSync` types alone change
seven other test files, so they get a task of their own.

## Task review

Codex task review `my3di13u-n8fjns` (2026-12-25), four findings, each
checked against the tree and answered here:

- F1 (minor): the wrapping was ambiguous. Ruling 3 gives the whole text.
- F2 (minor): three passages missing from the documentation. Ruling 5
  names them.
- F3 (major): partial comparisons. Test facts 1 to 4 compare the whole
  environment, tie it to the published profile, and cover both roles with
  and without test commands.
- F4 (minor): a brief at the exact byte limit. Not added. This task does
  not change the limits or how a brief is fitted to them, and the fitting
  has its own tests.
