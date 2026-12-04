// What the briefs say about test commands (design
// 2026-11-30-agent-run-tests-design.md, "Briefs and the handoff", D2,
// A7, A13; dogfood-11 ruling 10). The implement and correct briefs, only
// with test commands, list each command and the exact call, and state
// that a run is the agent's own feedback; the review brief, when the
// reviewed attempt's kept launch file exists, states that every test
// claim in the handoff is unverified. Without test commands nothing here
// reaches a brief, so the briefs stay v0.2.1's byte for byte.
import { Array as Arr } from "effect"
import type { TestCommandSpec } from "../domain/test-runs.ts"

/**
 * What the implement and correct briefs say about test commands: the launcher
 * and each command.
 */
export interface TestBrief {
  /** `<stateDir>/tl-test.sh`, the call the profile allows with arguments. */
  readonly launcher: string
  /** The configured test commands, in configuration order. */
  readonly commands: ReadonlyArray<TestCommandSpec>
}

/**
 * The heading the handoff lists the agent's runs under (design "Briefs and the
 * handoff").
 */
export const testRunsHeading =
  "Test runs (the agent's report, unverified by tarlatan)"

/**
 * The review brief's sentence when the reviewed attempt could run tests
 * (A13; dogfood-11 ruling 10): every test statement in the handoff is a
 * claim, whatever heading it sits under.
 */
export const testClaimsUnverified =
  "Every statement in the handoff about tests or their results is the " +
  "agent's unverified claim, " +
  "whatever heading it sits under."

/** The paragraph before the list of commands. */
const introduction =
  "You may run these test commands with the Bash tool, through " +
  "tarlatan's test runner, tl-test:"

/** The rules of a run, one per line (dogfood-11 ruling 10). */
const runRules = Arr.join(
  [
    "A run is your own feedback, not a gate, and tl-test's argument check " +
      "is not a security boundary.",
    "Read the result line tl-test prints last, not which files ran: the " +
      "runner decides which tests the files you name select.",
    "Give the Bash tool its maximum timeout, 600000 ms.",
    "A command with at most 1 file per run (maxFiles 1) takes one file.",
    "Never start a background service from a test.",
    "On macOS, mktemp -d without a template ignores TMPDIR.",
  ],
  "\n",
)

/** The handoff's instruction for the runs. */
const handoffInstruction =
  "In your handoff, list each run (the command's name, the files and " +
  "the result line) " +
  `under the heading "${testRunsHeading}".`

/**
 * The paragraphs "What to do" ends with when test commands are
 * configured: the introduction, one line per command, the rules of a run
 * and the handoff's instruction, joined by blank lines.
 */
export const testCommandsParagraphs = (brief: TestBrief): string =>
  Arr.join(
    [introduction, commandLines(brief), runRules, handoffInstruction],
    "\n\n",
  )

/** One line per command, in order. */
const commandLines = (brief: TestBrief): string =>
  Arr.join(
    Arr.map(brief.commands, (command) => commandLine(brief.launcher, command)),
    "\n",
  )

/**
 * One command: its name, its patterns, its time limit in seconds, the
 * most files per run and the exact call.
 */
const commandLine = (launcher: string, command: TestCommandSpec): string =>
  `- \`${command.name}\`: files matching ${patternList(command.files)}; ` +
  `time limit ${String(command.timeLimitSeconds)} s; ` +
  `at most ${String(command.maxFiles)} files per run ` +
  `(maxFiles ${String(command.maxFiles)}). ` +
  `Call: \`${launcher} ${command.name} <file>...\``

/** The patterns, each in backticks, separated by commas. */
const patternList = (patterns: ReadonlyArray<string>): string =>
  Arr.join(
    Arr.map(patterns, (pattern) => `\`${pattern}\``),
    ", ",
  )
