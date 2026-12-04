// One `tl-test` run, wired (design, "The runner, `tl-test`"; dogfood-10
// rulings 1, 4, 10, 11 and 12). The entry's words are checked first,
// before the launch file is read; the launch file's real path and the
// script's are refused under the client's scratch area before the launch
// file is opened; then it is read from the fixed argv position and
// decoded, and the worktree's and the temporary directory's real paths
// are refused there too; the files are
// checked as text and then in the worktree's real path, computed once;
// the run gets its own directory and output file; the group runs; and
// the tail and then the result line are written to stdout within one
// deadline, with the interruption watch still installed, the verdict read
// only after the tail was taken. Nothing is read from the current
// directory.
import { Array as Arr, Effect, Match, MutableRef, Option } from "effect"
import type { Scope } from "effect"
import { dirname } from "node:path"
import {
  TestDidNotStart,
  type TestRefused,
  type TestRun,
  testLimits,
} from "../domain/test-runs.ts"
import {
  checkEntryArguments,
  checkTestArguments,
  type EntryArguments,
} from "../features/test-arguments.ts"
import {
  commandEnvironment,
  type Environment,
} from "../features/test-environment.ts"
import {
  classifyRun,
  didNotStartVerdict,
  refusedVerdict,
} from "../features/test-outcome.ts"
import { platformSignalNumbers } from "../runtime/test-events.ts"
import { runTestGroup, watchInterruptions } from "../runtime/test-group.ts"
import { type RunWatch } from "../runtime/test-group-types.ts"
import {
  closeDescriptor,
  makeRunDirectory,
  openOutputFile,
  outputFileName,
  readOutputTail,
} from "../runtime/test-output.ts"
import { standardOutputSink } from "../runtime/test-stdout.ts"
import { inspectTestFile } from "../runtime/test-paths.ts"
import { type Launched, launchedFrom } from "./test-run-launch.ts"
import { printRun } from "./test-run-print.ts"
import type { Printed } from "./test-run-print.ts"

/** The words before the agent's: Node's path and the script's. */
const leadingWords = 2

/** The holder's script, relative to the directory above the facade's. */
const holderScriptPath = "runtime/test-holder.ts"

/**
 * Runs `tl-test` for its whole argv and environment, prints the tail and
 * the result line last, and returns the exit code (design step 6,
 * ruling 8), through {@link printRun} on stdout. Never fails.
 */
export const runTestEntry = (
  argv: ReadonlyArray<string>,
  env: Environment,
): Effect.Effect<number> =>
  Effect.scoped(
    Effect.gen(function* () {
      const watch = yield* watchInterruptions
      const printed = yield* printedRun(argv, env, watch)
      const sink = yield* standardOutputSink
      return yield* printRun(sink, printed, watch.received)
    }),
  )

/**
 * The run's printed parts: a refusal of the entry's words, or the named run's
 * verdict.
 */
const printedRun = (
  argv: ReadonlyArray<string>,
  env: Environment,
  watch: RunWatch,
): Effect.Effect<Printed, never, Scope.Scope> =>
  Effect.matchEffect(
    Effect.fromResult(checkEntryArguments(Arr.drop(argv, leadingWords))),
    {
      onFailure: (refused) => Effect.succeed(stopped(Option.none(), refused)),
      onSuccess: (entry) =>
        Effect.catch(namedRun(argv, env, watch, entry), (failure) =>
          Effect.succeed(stopped(Option.some(entry.name), failure)),
        ),
    },
  )

/** Reads the launch, checks the files, and runs the command. */
const namedRun = (
  argv: ReadonlyArray<string>,
  env: Environment,
  watch: RunWatch,
  entry: EntryArguments,
) =>
  Effect.gen(function* () {
    const launched = yield* launchedFrom(argv, entry.launchPath)
    const run = yield* Effect.fromResult(
      checkTestArguments(launched.launch.testCommands, entry.name, entry.files),
    )
    yield* Effect.forEach(
      run.files,
      (file) => inspectTestFile(launched.worktree, file),
      { discard: true },
    )
    return yield* startedRun(launched, run, env, watch)
  })

/**
 * Makes the run's directory and output file, runs the group, and classifies the
 * run (ruling 12).
 */
const startedRun = (
  launched: Launched,
  run: TestRun,
  env: Environment,
  watch: RunWatch,
) =>
  Effect.gen(function* () {
    const runDirectory = yield* makeRunDirectory(launched.tmpDir)
    const output = yield* Effect.acquireRelease(
      openOutputFile(`${runDirectory}/${outputFileName}`),
      closeDescriptor,
    )
    const ended = yield* groupEnded(launched, run, env, watch, {
      runDirectory,
      output,
    })
    const tail = yield* readOutputTail(output)
    const interruption = MutableRef.get(watch.received)
    const verdict = classifyRun({
      name: run.spec.name,
      timeLimitSeconds: run.spec.timeLimitSeconds,
      run: ended,
      interruption,
      signalNumbers: platformSignalNumbers,
    })
    return { name: Option.some(run.spec.name), tail, verdict } satisfies Printed
  })

/** Where a run's output goes: its directory and the open output file. */
interface RunFiles {
  readonly runDirectory: string
  readonly output: number
}

/** Runs the group over the files, within the run's time limit and graces. */
const groupEnded = (
  launched: Launched,
  run: TestRun,
  env: Environment,
  watch: RunWatch,
  files: RunFiles,
) =>
  runTestGroup(
    {
      node: launched.node,
      holderScript: `${holderRoot(launched)}/${holderScriptPath}`,
      argv: Arr.appendAll(run.spec.command, run.files),
      cwd: launched.worktree,
      env: commandEnvironment(env, run.spec.env, files.runDirectory),
      runDirectory: files.runDirectory,
      outputDescriptor: files.output,
      timeLimitSeconds: run.spec.timeLimitSeconds,
      graceAfterExitSeconds: testLimits.graceAfterExitSeconds,
      graceAtEndSeconds: testLimits.graceAtEndSeconds,
    },
    watch,
  )

/** The directory above the facade's, where the holder's script lives. */
const holderRoot = (launched: Launched) => dirname(dirname(launched.script))

/**
 * The verdict for a run that stopped before its group ran: REFUSED or DID NOT
 * START.
 */
const stopped = (
  name: Option.Option<string>,
  failure: TestRefused | TestDidNotStart,
): Printed => ({
  name,
  tail: "",
  verdict: Match.valueTags(failure, {
    TestRefused: (refused) => refusedVerdict(name, refused),
    TestDidNotStart: (unstarted) => didNotStartVerdict(name, unstarted.reason),
  }),
})
