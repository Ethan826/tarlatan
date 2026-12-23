// One `tl-test` run, wired (design, "The runner, `tl-test`"; dogfood-10
// rulings 1, 4, 10, 11 and 12). The entry's words are checked first,
// before the launch file is read; the launch file's real path and the
// script's are refused under the client's scratch area before the launch
// file is opened; then it is read from the fixed argv position and
// decoded, and the worktree's and the temporary directory's real paths
// are refused there too; the files are
// checked as text and then in the worktree's real path, computed once;
// then the runner's arguments are made from the checked files (dogfood-36
// rulings 4 and 5a: the files, or each file's package) and appended to the
// command; the run gets its own directory and output file; the group
// runs; and the tail, a refusal's hint (dogfood-32 ruling 3) and then the
// result line are written to stdout within one deadline, with the
// interruption watch still installed, the verdict read only after the
// tail was taken. Nothing is read from the current directory.
import { Array as Arr, Effect, Match, Option, Result, String } from "effect"
import type { Scope } from "effect"
import {
  type TestDidNotStart,
  type TestRefused,
  type TestRun,
} from "../domain/test-runs.ts"
import { refusalHint } from "../features/test-refusal-hint.ts"
import {
  checkEntryArguments,
  checkTestArguments,
  type EntryArguments,
} from "../features/test-arguments.ts"
import { type Environment } from "../features/test-environment.ts"
import { didNotStartVerdict, refusedVerdict } from "../features/test-outcome.ts"
import { checkedRunnerArguments } from "../features/test-runner-arguments.ts"
import { watchInterruptions } from "../runtime/test-group.ts"
import { type RunWatch } from "../runtime/test-group-types.ts"
import { standardOutputSink } from "../runtime/test-stdout.ts"
import { inspectTestFile } from "../runtime/test-paths.ts"
import { type Launched, launchedFrom } from "./test-run-launch.ts"
import { printRun } from "./test-run-print.ts"
import type { Printed } from "./test-run-print.ts"
import { startedRun } from "./test-run-start.ts"

/** The words before the agent's: Node's path and the script's. */
const leadingWords = 2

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

/**
 * Reads the launch, checks the files as text, and runs the command; a text
 * refusal is printed with its hint (dogfood-32 ruling 3).
 */
const namedRun = (
  argv: ReadonlyArray<string>,
  env: Environment,
  watch: RunWatch,
  entry: EntryArguments,
) =>
  Effect.flatMap(launchedFrom(argv, entry.launchPath), (launched) =>
    argumentsRun(launched, entry, env, watch),
  )

/**
 * The run of the entry's files once they pass as text, or their refusal
 * with its hint.
 */
const argumentsRun = (
  launched: Launched,
  entry: EntryArguments,
  env: Environment,
  watch: RunWatch,
): Effect.Effect<Printed, TestRefused | TestDidNotStart, Scope.Scope> =>
  Result.match(
    checkTestArguments(launched.launch.testCommands, entry.name, entry.files),
    {
      onFailure: (refused) =>
        Effect.succeed(hintedRefusal(launched, entry.name, refused)),
      onSuccess: (run) => inspectedRun(launched, run, env, watch),
    },
  )

/**
 * Checks the files in the worktree, then makes the runner's arguments from
 * them, which in the package form may still refuse a wildcard (dogfood-36
 * ruling 5a), and runs the command followed by those arguments (ruling 4).
 * The arguments are made only once every file has passed in the worktree
 * (correction F4).
 */
const inspectedRun = (
  launched: Launched,
  run: TestRun,
  env: Environment,
  watch: RunWatch,
): Effect.Effect<Printed, TestRefused | TestDidNotStart, Scope.Scope> =>
  Effect.flatMap(
    Effect.flatMap(
      Effect.forEach(
        run.files,
        (file) => inspectTestFile(launched.worktree, file),
        { discard: true },
      ),
      () => Effect.fromResult(checkedRunnerArguments(run)),
    ),
    runWith(launched, run, env, watch),
  )

/**
 * Starts the run with the command followed by `runnerArguments`, the only
 * words the holder gets after the command (dogfood-36 ruling 4).
 */
const runWith =
  (launched: Launched, run: TestRun, env: Environment, watch: RunWatch) =>
  (runnerArguments: ReadonlyArray<string>) =>
    startedRun(
      launched,
      {
        spec: run.spec,
        argv: Arr.appendAll(run.spec.command, runnerArguments),
      },
      env,
      watch,
    )

/**
 * A refusal of the files as text, with the line naming the command's
 * patterns before the result line when it is `no-pattern-match`.
 */
const hintedRefusal = (
  launched: Launched,
  name: string,
  refused: TestRefused,
): Printed => ({
  ...stopped(Option.some(name), refused),
  hint: refusalHint(launched.launch.testCommands, name, refused),
})

/**
 * The verdict for a run that stopped before its group ran: REFUSED or DID NOT
 * START.
 */
const stopped = (
  name: Option.Option<string>,
  failure: TestRefused | TestDidNotStart,
): Printed => ({
  name,
  tail: String.empty,
  hint: Option.none(),
  verdict: Match.valueTags(failure, {
    TestRefused: (refused) => refusedVerdict(name, refused),
    TestDidNotStart: (unstarted) => didNotStartVerdict(name, unstarted.reason),
  }),
})
