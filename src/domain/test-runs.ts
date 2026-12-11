// Agent-run tests (design 2026-11-30-agent-run-tests-design.md, "The
// runner, `tl-test`", "The time cap"; dogfood-10): the closed
// vocabularies of a run's outcome and of a refusal, the limits, the launch
// file `tl-test` reads, the holder's protocol and how a run ended. Features
// decides; Runtime runs the group; this module names what both share.
import { Data, Record, Schema } from "effect"

/**
 * The outcomes of one `tl-test` run, as the design's table names them
 * (C7). Each value is distinct from every other closed name: the session's
 * close kinds already hold `interrupted`.
 */
export const TestOutcomes = {
  Passed: "test-passed",
  Failed: "test-failed",
  Killed: "test-killed",
  TimedOut: "test-timed-out",
  Refused: "test-refused",
  DidNotStart: "test-did-not-start",
  Interrupted: "test-interrupted",
} as const
/** One of {@link TestOutcomes}. */
export const TestOutcome = Schema.Literals(Record.values(TestOutcomes))
/** One of {@link TestOutcomes}. */
export type TestOutcome = typeof TestOutcome.Type

/**
 * Why `tl-test` refused its arguments (design step 1, D1, C1, C8). The
 * REFUSED line prints the value and the argument it concerns. Since
 * dogfood-36 (ruling 5a), `package-pattern` refuses, in package form, a
 * file whose directory holds `...`, which `go help packages` reads as a
 * wildcard.
 */
export const TestRefusalReasons = {
  UnknownCommand: "unknown-command",
  NoFiles: "no-files",
  TooManyFiles: "too-many-files",
  NotPlainPath: "not-plain-path",
  LeadingDash: "leading-dash",
  NoPatternMatch: "no-pattern-match",
  NotRegularFile: "not-regular-file",
  LinkOnPath: "link-on-path",
  OutsideWorktree: "outside-worktree",
  ExtraFlag: "extra-flag",
  NoArguments: "no-arguments",
  PackagePattern: "package-pattern",
} as const
/** One of {@link TestRefusalReasons}. */
export const TestRefusalReason = Schema.Literals(
  Record.values(TestRefusalReasons),
)
/** One of {@link TestRefusalReasons}. */
export type TestRefusalReason = typeof TestRefusalReason.Type

/**
 * How `tl-test` passes a run's checked files to the runner (dogfood-36
 * ruling 1; design 2026-12-10-go-package-tests-design.md): `Files` passes
 * them as named, `Package` passes the directory of each, written `./<dir>`
 * or `.`, once per directory. The configuration writes them `"files"` and
 * `"package"`; those outside tokens stay in the decoder
 * (src/format/test-command-pass-as.ts).
 */
export const TestArgumentForms = {
  Files: "pass-as-files",
  Package: "pass-as-package",
} as const
/** One of {@link TestArgumentForms}. */
export const TestArgumentForm = Schema.Literals(
  Record.values(TestArgumentForms),
)
/** One of {@link TestArgumentForms}. */
export type TestArgumentForm = typeof TestArgumentForm.Type

/**
 * The longest time limit a test command may have, in seconds (design, "The time
 * cap").
 */
const maxTimeLimitSeconds = 540

/** An absolute path: text starting with `/`. */
const absolutePath = Schema.String.check(Schema.isStartingWith("/"))

/** Text of at least one character. */
const nonEmptyText = Schema.String.check(Schema.isNonEmpty())

/**
 * One configured test command, as the launch file holds it (design,
 * "Configuration"): what the agent types, the argv it runs, the patterns of
 * files it may pass, fixed environment additions, its time limit in whole
 * seconds (1 to 540), the most files per run and how the files reach the
 * runner. No word of the argv is empty: Node's `spawn` throws on an empty
 * program before any listener could report it. `passAs` is required
 * (dogfood-36 ruling 2): the writer always writes it, so a launch file
 * without it is refused, never read as the files form.
 */
export const TestCommandSpec = Schema.Struct({
  name: nonEmptyText,
  command: Schema.NonEmptyArray(nonEmptyText),
  files: Schema.Array(nonEmptyText),
  env: Schema.Record(Schema.String, Schema.String),
  timeLimitSeconds: Schema.Int.check(
    Schema.isBetween({ minimum: 1, maximum: maxTimeLimitSeconds }),
  ),
  maxFiles: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  passAs: TestArgumentForm,
})
/** One configured test command; see {@link TestCommandSpec}. */
export type TestCommandSpec = typeof TestCommandSpec.Type

/**
 * The launch file tarlatan writes before a launch and `tl-test` reads at a
 * fixed argv position (D3, C8): the worktree, the launch's temporary
 * directory and the test commands.
 */
export const TestLaunch = Schema.Struct({
  worktree: absolutePath,
  tmpDir: absolutePath,
  testCommands: Schema.Array(TestCommandSpec),
})
/** A decoded launch file; see {@link TestLaunch}. */
export type TestLaunch = typeof TestLaunch.Type

/**
 * A run whose arguments passed the text checks: the command and the files, in
 * the order given.
 */
export interface TestRun {
  readonly spec: TestCommandSpec
  readonly files: ReadonlyArray<string>
}

/**
 * `tl-test` refused its arguments: the reason, and the argument it
 * concerns, empty when there is none, as for `no-files` (D1, C1).
 */
export class TestRefused extends Data.TaggedError("TestRefused")<{
  readonly reason: TestRefusalReason
  readonly argument: string
}> {}

/** The run could not start, with the reason the DID NOT START line prints. */
export class TestDidNotStart extends Data.TaggedError("TestDidNotStart")<{
  readonly reason: string
}> {}
/** The longest grace between SIGTERM and SIGKILL, in seconds (A14). */
const maxGraceSeconds = 10
/**
 * The grace after the command ended on its own, in seconds (owner ruling 6).
 */
const graceAfterExitSeconds = 1
/**
 * The grace at the time limit or on interruption, in seconds (owner ruling 6).
 */
const graceAtEndSeconds = 5
/**
 * Files per run when the configuration names no `maxFiles` (coordinator's
 * call).
 */
const defaultMaxFiles = 50
/** The most lines of output printed before the result line (design step 6). */
const tailLines = 60
/** The most bytes of output printed before the result line: 16 KiB (A9). */
const tailBytes = 16384

/**
 * The limits of a run, exactly as the plan fixes them (dogfood-10 ruling 2).
 */
export const testLimits = {
  maxTimeLimitSeconds,
  maxGraceSeconds,
  graceAfterExitSeconds,
  graceAtEndSeconds,
  defaultMaxFiles,
  tailLines,
  tailBytes,
} as const

/** KILLED's exit code (design, "The runner"). */
const killedExitCode = 2
/** TIMED OUT's exit code. */
const timedOutExitCode = 3
/** REFUSED's exit code. */
const refusedExitCode = 4
/** DID NOT START's exit code. */
const didNotStartExitCode = 5
/** INTERRUPTED's exit code. */
const interruptedExitCode = 6

/**
 * The exit code of each outcome: 0 to 6 in the table's order (design, "The
 * runner").
 */
const exitCodes: Record.ReadonlyRecord<TestOutcome, number> = {
  [TestOutcomes.Passed]: 0,
  [TestOutcomes.Failed]: 1,
  [TestOutcomes.Killed]: killedExitCode,
  [TestOutcomes.TimedOut]: timedOutExitCode,
  [TestOutcomes.Refused]: refusedExitCode,
  [TestOutcomes.DidNotStart]: didNotStartExitCode,
  [TestOutcomes.Interrupted]: interruptedExitCode,
}

/**
 * The exit code `tl-test` ends with for `outcome`: PASSED 0 to INTERRUPTED 6.
 */
export const outcomeExitCode = (outcome: TestOutcome): number =>
  exitCodes[outcome]
