// What `tl-test` reads before it runs: its argv words and the launch file,
// resolved to real paths none of which may lie in the client's scratch area.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { TestDidNotStart, TestLaunch } from "../domain/test-runs.ts"
import { uncompilablePattern } from "../features/test-arguments.ts"
import {
  clientScratchRole,
  type Environment,
} from "../features/test-environment.ts"
import { realPathOf } from "../runtime/test-paths.ts"
import { readLaunchText } from "../runtime/test-launch-text.ts"

/** `tl-test`'s own files and the decoded launch, every path real. */
export interface Launched {
  readonly node: string
  readonly script: string
  readonly worktree: string
  readonly tmpDir: string
  readonly launch: TestLaunch
}

/** The index of `tl-test`'s script in its argv, after Node's path. */
const scriptIndex = 1

/** Decodes the launch file's text as JSON (D3). */
const decodeLaunch = Schema.decodeUnknownEffect(
  Schema.fromJsonString(TestLaunch),
)

/**
 * `tl-test`'s own paths and the decoded launch file (D3, C8, ruling 10):
 * the launch file, its temporary directory, its worktree and `tl-test`'s
 * script are resolved to real paths, and none may lie under the client's
 * scratch area. The launch file's and the script's are refused before the
 * launch file is opened, so a file there is never read (review finding
 * F5). The worktree's real path is computed here, once (C1).
 */
export const launchedFrom = (argv: ReadonlyArray<string>, launchPath: string) =>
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

/**
 * One word of `tl-test`'s own argv, which Node always gives; DID NOT START if
 * it is missing.
 */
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

/**
 * DID NOT START when any of `tl-test`'s real paths lies in the client's default
 * writable area (probe 1).
 */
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
