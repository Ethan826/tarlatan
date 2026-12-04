// Shared steps of the `startClientWith` tests: a temporary directory, a launch,
// the texts of a run, and a release the client waits for.
// Split from spawn.test.ts; its full header is in spawn.test.ts.
import { it } from "@effect/vitest"
import { Effect, Result, Stream } from "effect"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { type StdoutLine } from "../../src/domain/process.ts"
import {
  type ClientLaunch,
  type RunningClient,
} from "../../src/runtime/client-launch.ts"
import {
  boundedReleaseLoop,
  clientStartMillis,
  startClientWithoutListing,
} from "./client-start.ts"

/** Runs `use` with a fresh temporary directory, removed afterwards. */
export const withTemporaryDirectory = <A, E>(
  use: (dir: string) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-spawn-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

/** A test that runs `body` in a fresh temporary directory, within the client
 * starter's time budget. */
export const inDirectory = (
  name: string,
  body: (dir: string) => Effect.Effect<void, unknown>,
) => {
  it.effect(name, () => withTemporaryDirectory(body), clientStartMillis)
}

/**
 * The starter of every test here whose fact is neither the listing nor
 * the start time: it starts no `ps` (correction 2, finding F3). The
 * process-group and start-time test keeps the real listing.
 */
export const startClient = startClientWithoutListing

const plainEnvironment = { PATH: "/usr/bin:/bin" }

/** A launch of `argv` in `dir` with the plain environment, raw output at
 * `<dir>/raw`. */
export const launchIn = (
  dir: string,
  argv: ClientLaunch["argv"],
): ClientLaunch => ({
  argv,
  cwd: dir,
  env: plainEnvironment,
  rawPath: `${dir}/raw`,
})

/** The text of stdout lines; a line that is not UTF-8 shows as a marker no test
 * expects. */
export const textsOf = (lines: Iterable<StdoutLine>) =>
  Array.from(lines, (line) => Result.getOrElse(line, () => "<not UTF-8>"))

/** Starts the launch, collects every line and waits for the exit. */
export const runToEnd = (launch: ClientLaunch) =>
  Effect.gen(function* () {
    const running = yield* startClient(launch)
    const lines = textsOf(yield* Stream.runCollect(running.lines))
    const exit = yield* running.exit
    return { running, lines, exit }
  })

/** A shell loop that runs until the file named by `$1` exists, or ends on its
 * own after the test's time budget. */
export const waitForRelease = boundedReleaseLoop(clientStartMillis)

/** The release file of a test in `dir`. */
const releaseIn = (dir: string) => `${dir}/release`

/**
 * Runs `use` with the release file of `dir`, and creates that file
 * however `use` ends. The cleanup is installed before the client starts,
 * so a test interrupted between the spawn and the start's return, while
 * the start's `ps -A` runs, still releases the loop it started; the
 * loop's own bound ends it should the directory be gone first.
 */
export const withRelease = <A, E>(
  dir: string,
  use: (release: string) => Effect.Effect<A, E>,
) =>
  Effect.ensuring(
    use(releaseIn(dir)),
    Effect.sync(() => {
      writeFileSync(releaseIn(dir), "")
    }),
  )

/** Creates the release file, then waits for the client's exit, whatever `use`
 * did. */
export const releasing = <A, E>(
  running: RunningClient,
  release: string,
  use: Effect.Effect<A, E>,
) =>
  Effect.ensuring(
    use,
    Effect.andThen(
      Effect.sync(() => {
        writeFileSync(release, "")
      }),
      Effect.ignore(running.exit),
    ),
  )
