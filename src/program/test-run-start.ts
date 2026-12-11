// The start of one `tl-test` run whose files passed every check (design,
// "The runner, `tl-test`"; dogfood-10 ruling 12), apart from test-run.ts:
// the run gets its own directory and output file, the holder runs the
// argv test-run.ts built, the command followed by the runner's arguments
// (dogfood-36 ruling 4), and the run is classified once the tail was taken.
import { type Array as Arr, Effect, MutableRef, Option } from "effect"
import { dirname } from "node:path"
import { type TestCommandSpec, testLimits } from "../domain/test-runs.ts"
import {
  commandEnvironment,
  type Environment,
} from "../features/test-environment.ts"
import { classifyRun } from "../features/test-outcome.ts"
import { platformSignalNumbers } from "../runtime/test-events.ts"
import { runTestGroup } from "../runtime/test-group.ts"
import { type RunWatch } from "../runtime/test-group-types.ts"
import {
  closeDescriptor,
  makeRunDirectory,
  openOutputFile,
  outputFileName,
  readOutputTail,
} from "../runtime/test-output.ts"
import type { Launched } from "./test-run-launch.ts"
import type { Printed } from "./test-run-print.ts"

/**
 * A run ready to start: its command's spec and the whole argv the holder
 * runs, the command followed by the runner's arguments (dogfood-36
 * ruling 4); nothing else reaches the argv.
 */
export interface ReadyRun {
  readonly spec: TestCommandSpec
  readonly argv: Arr.NonEmptyReadonlyArray<string>
}

/** Where a run's output goes: its directory and the open output file. */
interface RunFiles {
  readonly runDirectory: string
  readonly output: number
}

/** The holder's script, relative to the directory above the facade's. */
const holderScriptPath = "runtime/test-holder.ts"

/**
 * Makes the run's directory and output file, runs the group, and classifies the
 * run (ruling 12).
 */
export const startedRun = (
  launched: Launched,
  ready: ReadyRun,
  env: Environment,
  watch: RunWatch,
) =>
  Effect.gen(function* () {
    const runDirectory = yield* makeRunDirectory(launched.tmpDir)
    const output = yield* Effect.acquireRelease(
      openOutputFile(`${runDirectory}/${outputFileName}`),
      closeDescriptor,
    )
    const ended = yield* groupEnded(launched, ready, env, watch, {
      runDirectory,
      output,
    })
    const tail = yield* readOutputTail(output)
    const interruption = MutableRef.get(watch.received)
    const verdict = classifyRun({
      name: ready.spec.name,
      timeLimitSeconds: ready.spec.timeLimitSeconds,
      run: ended,
      interruption,
      signalNumbers: platformSignalNumbers,
    })
    const name = Option.some(ready.spec.name)
    return { name, tail, hint: Option.none(), verdict } satisfies Printed
  })

/** Runs the group on the run's argv, within its time limit and graces. */
const groupEnded = (
  launched: Launched,
  ready: ReadyRun,
  env: Environment,
  watch: RunWatch,
  files: RunFiles,
) =>
  runTestGroup(
    {
      node: launched.node,
      holderScript: `${holderRoot(launched)}/${holderScriptPath}`,
      argv: ready.argv,
      cwd: launched.worktree,
      env: commandEnvironment(env, ready.spec.env, files.runDirectory),
      runDirectory: files.runDirectory,
      outputDescriptor: files.output,
      timeLimitSeconds: ready.spec.timeLimitSeconds,
      graceAfterExitSeconds: testLimits.graceAfterExitSeconds,
      graceAtEndSeconds: testLimits.graceAtEndSeconds,
    },
    watch,
  )

/** The directory above the facade's, where the holder's script lives. */
const holderRoot = (launched: Launched) => dirname(dirname(launched.script))
