// Independent complete editing brief goldens for dogfood-43b. The shared
// sections use the existing pre-Codex brief fixtures. The check commands
// include a command that runs tests, as in Heald's configuration.
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { treeA } from "../features/session-fixtures.ts"
import { fresh, withDenials } from "./brief-fixtures.ts"
import {
  correctProgressSection,
  implementProgressSection,
} from "./brief-progress-fixtures.ts"
import {
  denialsWithTests,
  denialsWithoutTests,
} from "./codex-denials-goldens.ts"
import { incompleteWorkParagraph } from "./work-incomplete-brief.ts"

/** The launch's test commands, when configured. */
export const tests = {
  launcher: "/state/tl-test.sh",
  commands: [
    {
      name: "unit",
      command: ["bun", "test"] as const,
      files: ["test/**/*.test.ts"],
      env: {},
      timeLimitSeconds: 300,
      maxFiles: 4,
      passAs: TestArgumentForms.Files,
    },
  ],
}

/** The implement input without test commands. */
export const implementInput = {
  task: "Add a greeting.\n",
  rulings: [],
  checkCommands: ["bun run check", "bun run test"],
}

/** The correct input without test commands. */
export const correctInput = {
  ...implementInput,
  findingsFile: "F1: fix it.\n",
  priorHandoff: "Done.\n",
  tree: treeA,
}

/** The common implement brief, through the handoff instruction. */
export const implementOpening =
  "You are the implementer for one task in this repository.\n" +
  `${fresh}

${implementProgressSection}

## Task

Add a greeting.

## Owner rulings

None.

## What to do

Carry out the task in the working directory. Do not commit. End your
reply with a short handoff: what you changed, what you left undone, and
what the reviewer should check.

${incompleteWorkParagraph}`

/** The common correction brief, through the handoff instruction. */
export const correctOpening =
  "You are the corrector for one task in this repository.\n" +
  `${fresh}

You correct tree ${treeA}. The working directory holds that tree, and
the owner's findings below were made against it.

${correctProgressSection}

## Task

Add a greeting.

## Owner rulings

None.

## Findings to address

F1: fix it.

## Handoff from the previous step

Done.

## What to do

Address each finding in the working directory. Do not commit. End your
reply with a short handoff: what you changed for each finding and what
you left open.

${incompleteWorkParagraph}`

const codexChecks =
  "You may run these check commands in your shell, each exactly as " +
  "written: `bun run check`, `bun run test`. They run in the sandbox, with " +
  "no network and the git directories read-only."

const claudeChecks =
  "You may run these check commands with the Bash tool, each exactly as " +
  "written: `bun run check`, `bun run test`. They run in the Bash sandbox, " +
  "with no network and the git directories read-only; give the Bash tool " +
  "a timeout of 600000 ms."

const testCommand =
  "- `unit`: files matching `test/**/*.test.ts`; time limit 300 s; " +
  "at most 4 files per run (maxFiles 4). " +
  "Call: `/state/tl-test.sh unit <file>...`"

const runRules = (waiting: string) =>
  [
    "A run is your own feedback, not a gate, and tl-test's argument " +
      "check is not a security boundary.",
    "Read the result line tl-test prints last, not which files ran: " +
      "the runner decides which tests the files you name select.",
    waiting,
    "A command with at most 1 file per run (maxFiles 1) takes one file.",
    "Never start a background service from a test.",
    "On macOS, mktemp -d without a template ignores TMPDIR.",
    "tl-test's REFUSED result is about your arguments, not a denial: " +
      "read its reason, fix the arguments and run again; the rule to " +
      "quote a refusal and stop applies to the sandbox, not to it.",
  ].join("\n")

const testHandoff =
  "In your handoff, list each run (the command's name, the files and " +
  "the result line) under the heading \"Test runs (the agent's " +
  'report, unverified by tarlatan)".'

const codexTests = [
  "You may run these test commands in your shell, through " +
    "tarlatan's test runner, tl-test:",
  testCommand,
  runRules(
    "A run can outlast one shell call: keep reading its output until " +
      "tl-test prints its result line, and do not start a second run " +
      "meanwhile.",
  ),
  testHandoff,
].join("\n\n")

const claudeTests = [
  "You may run these test commands with the Bash tool, through " +
    "tarlatan's test runner, tl-test:",
  testCommand,
  runRules("Give the Bash tool its maximum timeout, 600000 ms."),
  testHandoff,
].join("\n\n")

const codexSearch =
  "## Searching\n\n" +
  "To find code, search the working directory with `rg` in your shell, for\n" +
  "example `rg -n 'name' src`, rather than opening files one at a time to\n" +
  "look for it."

/** The pre-dogfood-43b Codex brief when test commands are configured. */
export const codexWithTests = (opening: string) =>
  `${opening}\n\n${codexChecks}\n\n${codexTests}\n\n${codexSearch}` +
  `\n\n## Denials\n\n${denialsWithTests}\n`

/** The Codex brief with ruling 2's text and no test paragraphs. */
export const codexWithoutTests = (opening: string) =>
  `${opening}\n\n${codexChecks}\n\n${codexSearch}` +
  `\n\n## Denials\n\n${denialsWithoutTests}\n`

/** The pre-dogfood-43b Claude brief with test commands. */
export const claudeWithTests = (opening: string) =>
  withDenials(`${opening}\n\n${claudeChecks}\n\n${claudeTests}\n`)

/** The pre-dogfood-43b Claude brief without test commands. */
export const claudeWithoutTests = (opening: string) =>
  withDenials(`${opening}\n\n${claudeChecks}\n`)
