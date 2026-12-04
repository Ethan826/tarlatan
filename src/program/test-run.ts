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
import {
  Array as Arr,
  Duration,
  Effect,
  Match,
  MutableRef,
  Option,
  Schema,
} from "effect"
import type { Scope } from "effect"
import { dirname } from "node:path"
import {
  TestDidNotStart,
  TestLaunch,
  type TestRefused,
  type TestRun,
  testLimits,
} from "../domain/test-runs.ts"
import {
  checkEntryArguments,
  checkTestArguments,
  clientScratchRole,
  commandEnvironment,
  type EntryArguments,
  type Environment,
  uncompilablePattern,
} from "../features/test-arguments.ts"
import {
  classifyRun,
  didNotStartVerdict,
  printedLine,
  printedTail,
  refusedVerdict,
  type TestVerdict,
  unlessInterrupted,
  unprintedExitCode,
} from "../features/test-outcome.ts"
import { platformSignalNumbers } from "../runtime/test-events.ts"
import {
  type RunWatch,
  runTestGroup,
  watchInterruptions,
} from "../runtime/test-group.ts"
import {
  closeDescriptor,
  makeRunDirectory,
  openOutputFile,
  outputFileName,
  printDeadlineSeconds,
  readOutputTail,
  standardOutputSink,
  type TextSink,
} from "../runtime/test-output.ts"
import {
  inspectTestFile,
  readLaunchText,
  realPathOf,
} from "../runtime/test-paths.ts"

/**
 * What `tl-test` prints: the name it gives, the output's tail, and the
 * verdict as the run left it, which an interruption before the result
 * line can still replace (rulings 7 and 8).
 */
export interface Printed {
  readonly name: Option.Option<string>
  readonly tail: string
  readonly verdict: TestVerdict
}

/** `tl-test`'s own files and the decoded launch, every path real. */
interface Launched {
  readonly node: string
  readonly script: string
  readonly worktree: string
  readonly tmpDir: string
  readonly launch: TestLaunch
}

/** The index of `tl-test`'s script in its argv, after Node's path. */
const scriptIndex = 1

/** The words before the agent's: Node's path and the script's. */
const leadingWords = 2

/** The holder's script, relative to the directory above the facade's. */
const holderScriptPath = "runtime/test-holder.ts"

/** Decodes the launch file's text as JSON (D3). */
const decodeLaunch = Schema.decodeUnknownEffect(
  Schema.fromJsonString(TestLaunch),
)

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
 * Prints the tail, then the result line, through `sink`, and returns the
 * exit code (A9, rulings 7, 8 and 12; the owner's rulings R4(a) and (b)).
 * The verdict is read only after stdout took the whole tail: an
 * interruption recorded in `received` before then, even one that came
 * while stdout was full, turns it into INTERRUPTED, exit 6 (correction 3,
 * F3). The whole print has one deadline, {@link printDeadlineSeconds};
 * when it passes, or a write fails for good, the code is
 * {@link unprintedExitCode}, never the outcome's (F1). Never fails.
 */
export const printRun = (
  sink: TextSink,
  printed: Printed,
  received: MutableRef.MutableRef<Option.Option<string>>,
): Effect.Effect<number> =>
  Effect.map(
    Effect.timeoutOption(
      Effect.option(printedParts(sink, printed, received)),
      Duration.seconds(printDeadlineSeconds),
    ),
    (delivered) =>
      Option.getOrElse(Option.flatten(delivered), () => unprintedExitCode),
  )

/** Writes the tail, reads the verdict as it now stands, writes its line, and gives its code. */
const printedParts = (
  sink: TextSink,
  printed: Printed,
  received: MutableRef.MutableRef<Option.Option<string>>,
) =>
  Effect.gen(function* () {
    yield* sink(printedTail(printed.tail))
    const verdict = unlessInterrupted(
      printed.name,
      MutableRef.get(received),
      printed.verdict,
    )
    yield* sink(printedLine(verdict))
    return verdict.exitCode
  })

/** The run's printed parts: a refusal of the entry's words, or the named run's verdict. */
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
 * `tl-test`'s own paths and the decoded launch file (D3, C8, ruling 10):
 * the launch file, its temporary directory, its worktree and `tl-test`'s
 * script are resolved to real paths, and none may lie under the client's
 * scratch area. The launch file's and the script's are refused before the
 * launch file is opened, so a file there is never read (review finding
 * F5). The worktree's real path is computed here, once (C1).
 */
const launchedFrom = (argv: ReadonlyArray<string>, launchPath: string) =>
  Effect.gen(function* () {
    const node = yield* argvWord(argv, 0, "Node's path")
    const script = yield* Effect.flatMap(
      argvWord(argv, scriptIndex, "tl-test's script"),
      realPathOfScript,
    )
    const launchFile = yield* realPathOf(launchPath, "the launch file")
    yield* refuseClientScratch({
      "the launch file": launchFile,
      "tl-test's script": script,
    })
    const launch = yield* Effect.flatMap(
      readLaunchText(launchFile),
      decodedLaunch,
    )
    yield* refuseUncompilable(launch)
    const worktree = yield* realPathOf(launch.worktree, "the worktree")
    const tmpDir = yield* realPathOf(launch.tmpDir, "the temporary directory")
    yield* refuseClientScratch({
      "the temporary directory": tmpDir,
      "the worktree": worktree,
    })
    return { node, script, worktree, tmpDir, launch } satisfies Launched
  })

/** Makes the run's directory and output file, runs the group, and classifies the run (ruling 12). */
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
    const ended = yield* runTestGroup(
      {
        node: launched.node,
        holderScript: `${dirname(dirname(launched.script))}/${holderScriptPath}`,
        argv: Arr.appendAll(run.spec.command, run.files),
        cwd: launched.worktree,
        env: commandEnvironment(env, run.spec.env, runDirectory),
        runDirectory,
        outputDescriptor: output,
        timeLimitSeconds: run.spec.timeLimitSeconds,
        graceAfterExitSeconds: testLimits.graceAfterExitSeconds,
        graceAtEndSeconds: testLimits.graceAtEndSeconds,
      },
      watch,
    )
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

/** One word of `tl-test`'s own argv, which Node always gives; DID NOT START if it is missing. */
const argvWord = (argv: ReadonlyArray<string>, index: number, role: string) =>
  Effect.fromOption(
    Arr.get(argv, index),
    () => new TestDidNotStart({ reason: `${role} is missing from argv` }),
  )

/** The real path of `tl-test`'s own script. */
const realPathOfScript = (script: string) =>
  realPathOf(script, "tl-test's script")

/** The decoded launch file; DID NOT START when it is not one. */
const decodedLaunch = (text: string) =>
  Effect.mapError(
    decodeLaunch(text),
    () =>
      new TestDidNotStart({
        reason: "the launch file is not a valid launch file",
      }),
  )

/**
 * DID NOT START when a file pattern of the launch cannot be compiled, as
 * one above picomatch's 65,536 characters (A12, review finding F3 of
 * correction 2), so a launch Schema decoded never makes the checks throw.
 */
const refuseUncompilable = (launch: TestLaunch) =>
  Option.match(uncompilablePattern(launch.testCommands), {
    onNone: () => Effect.void,
    onSome: (reason) => Effect.fail(new TestDidNotStart({ reason })),
  })

/** DID NOT START when any of `tl-test`'s real paths lies in the client's default writable area (probe 1). */
const refuseClientScratch = (realPaths: Environment) =>
  Option.match(clientScratchRole(realPaths), {
    onNone: () => Effect.void,
    onSome: (role) =>
      Effect.fail(
        new TestDidNotStart({
          reason: `${role} lies in the client's default writable area`,
        }),
      ),
  })

/** The verdict for a run that stopped before its group ran: REFUSED or DID NOT START. */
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
