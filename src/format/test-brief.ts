// What the briefs say about test commands (design
// 2026-11-30-agent-run-tests-design.md, "Briefs and the handoff", D2,
// A7, A13; dogfood-11 ruling 10). The implement and correct briefs, only
// with test commands, list each command and the exact call, and state
// that a run is the agent's own feedback; the review brief, when the
// reviewed attempt's kept launch file exists, states that every test
// claim in the handoff is unverified. Without test commands nothing here
// reaches a brief, so the briefs stay v0.2.1's byte for byte. Since
// dogfood-32 a command's configured example follows its call, and the run
// rules say that `tl-test`'s REFUSED is about the arguments. Since
// dogfood-36 a package-form command's line ends with a note that
// `tl-test` runs each named file's package.
import { Array as Arr, Option, type Record, String as Str } from "effect"
import {
  TestArgumentForms,
  type TestArgumentForm,
  type TestCommandSpec,
} from "../domain/test-runs.ts"

/**
 * A test command as a brief shows it: the launch file's spec and the
 * configured `example`, if any (dogfood-32 ruling 2).
 */
export type BriefedTestCommand = TestCommandSpec & {
  readonly example?: string
}

/**
 * What the implement and correct briefs say about test commands: the launcher
 * and each command.
 */
export interface TestBrief {
  /** `<stateDir>/tl-test.sh`, the call the profile allows with arguments. */
  readonly launcher: string
  /** The configured test commands, in configuration order. */
  readonly commands: ReadonlyArray<BriefedTestCommand>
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
export const testClaimsUnverified = Str.ReducerConcat.combineAll([
  "Every statement in the handoff about tests or their results is the ",
  "agent's unverified claim, ",
  "whatever heading it sits under.",
])

/** The paragraph before the list of commands. */
const introduction = Str.ReducerConcat.combineAll([
  "You may run these test commands with the Bash tool, through ",
  "tarlatan's test runner, tl-test:",
])

/** The paragraph before the list of commands, for Codex's shell. */
const codexIntroduction = Str.ReducerConcat.combineAll([
  "You may run these test commands in your shell, through ",
  "tarlatan's test runner, tl-test:",
])

/**
 * Claude's waiting rule: the Bash tool's maximum timeout covers
 * `tl-test`'s limit.
 */
const bashTimeoutRule = "Give the Bash tool its maximum timeout, 600000 ms."

/**
 * Codex's waiting rule (Codex editing design, "`tl-test` under Codex"):
 * a shell call yields within seconds while the process runs on, so the
 * agent keeps reading until the result line and starts no second run.
 */
const codexWaitRule = Str.ReducerConcat.combineAll([
  "A run can outlast one shell call: keep reading its output until ",
  "tl-test prints its result line, and do not start a second run meanwhile.",
])

/**
 * The rule that `tl-test`'s REFUSED is not a denial (dogfood-32 ruling 2,
 * GitHub #8): it concerns the arguments, so the agent reads the reason,
 * fixes them and runs again; the briefs' rule to quote a refusal and stop
 * is the sandbox's.
 */
const refusedRule = Str.ReducerConcat.combineAll([
  "tl-test's REFUSED result is about your arguments, not a denial: read ",
  "its reason, fix the arguments and run again; the rule to quote a ",
  "refusal and stop applies to the sandbox, not to it.",
])

/**
 * The rules of a run, one per line (dogfood-11 ruling 10), with the
 * client's waiting rule third and the REFUSED rule last.
 */
const runRulesWith = (waitRule: string) =>
  Arr.join(
    [
      Str.ReducerConcat.combineAll([
        "A run is your own feedback, not a gate, and tl-test's argument ",
        "check is not a security boundary.",
      ]),
      Str.ReducerConcat.combineAll([
        "Read the result line tl-test prints last, not which files ran: the ",
        "runner decides which tests the files you name select.",
      ]),
      waitRule,
      "A command with at most 1 file per run (maxFiles 1) takes one file.",
      "Never start a background service from a test.",
      "On macOS, mktemp -d without a template ignores TMPDIR.",
      refusedRule,
    ],
    "\n",
  )

/**
 * What a command's line ends with for each form (dogfood-36 ruling 6):
 * nothing for the files form, so its line is unchanged; for the package
 * form, the sentence that `tl-test` runs the package of each named file.
 */
const formNotes: Record.ReadonlyRecord<TestArgumentForm, string> = {
  [TestArgumentForms.Files]: Str.empty,
  [TestArgumentForms.Package]: Str.ReducerConcat.combineAll([
    ". tl-test runs the package of each named file: the runner gets the ",
    "file's directory as ./<dir>, once per directory.",
  ]),
}

/** The handoff's instruction for the runs. */
const handoffInstruction = Str.ReducerConcat.combineAll([
  "In your handoff, list each run (the command's name, the files and ",
  "the result line) ",
  `under the heading "${testRunsHeading}".`,
])

/**
 * The paragraphs "What to do" ends with when test commands are
 * configured: the introduction, one line per command, the rules of a run
 * and the handoff's instruction, joined by blank lines.
 */
export const testCommandsParagraphs = (brief: TestBrief): string =>
  Arr.join(
    [
      introduction,
      commandLines(brief),
      runRulesWith(bashTimeoutRule),
      handoffInstruction,
    ],
    "\n\n",
  )

/**
 * {@link testCommandsParagraphs} for a Codex editor (Codex editing design,
 * "`tl-test` under Codex"): the shell in place of the Bash tool, and the
 * rule to keep reading until the result line in place of the Bash
 * timeout. Claude's paragraphs do not change.
 */
export const codexTestCommandsParagraphs = (brief: TestBrief): string =>
  Arr.join(
    [
      codexIntroduction,
      commandLines(brief),
      runRulesWith(codexWaitRule),
      handoffInstruction,
    ],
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
 * most files per run and the exact call, then the call with its example
 * when one is configured (dogfood-32 ruling 2), then, for the package
 * form only, the note that `tl-test` runs each named file's package
 * (dogfood-36 ruling 6). A files-form command's line is 0.3.5's byte for
 * byte.
 */
const commandLine = (launcher: string, command: BriefedTestCommand): string =>
  Str.ReducerConcat.combineAll([
    `- \`${command.name}\`: files matching ${patternList(command.files)}; `,
    `time limit ${String(command.timeLimitSeconds)} s; `,
    `at most ${String(command.maxFiles)} files per run `,
    `(maxFiles ${String(command.maxFiles)}). `,
    `Call: \`${launcher} ${command.name} <file>...\``,
    exampleNote(launcher, command),
    formNotes[command.passAs],
  ])

/**
 * The note after a command's call: `; e.g.` and the call with its example,
 * as code; empty for a command without one.
 */
const exampleNote = (launcher: string, command: BriefedTestCommand): string =>
  Option.match(Option.fromNullishOr(command.example), {
    onNone: () => Str.empty,
    onSome: (example) => `; e.g. \`${launcher} ${command.name} ${example}\``,
  })

/** The patterns, each in backticks, separated by commas. */
const patternList = (patterns: ReadonlyArray<string>): string =>
  Arr.join(
    Arr.map(patterns, (pattern) => `\`${pattern}\``),
    ", ",
  )
