// The steps of the inherited-pipe tests: polling, the process listing
// that `ps` gives, the release and the readers of the done marker.
// Split from inherited-pipe.test.ts; its full header is in
// inherited-pipe.test.ts.
import { expect } from "@effect/vitest"
import {
  Array as Arr,
  Duration,
  Effect,
  Fiber,
  Number as Num,
  Option,
  Schedule,
  String as Str,
} from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { LocalZone } from "../../src/domain/launcher.ts"
import type { ProcessRow } from "../../src/domain/process.ts"
import { decodePs } from "../../src/format/ps.ts"
import { implement } from "../../src/program/implement.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import type { RunningClient } from "../../src/runtime/client-launch.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import {
  watchMillis,
  waitBoundSeconds,
  pollMillis,
  descendantPathOf,
  startedPathOf,
  releasePathOf,
  donePathOf,
  descendantScript,
  realLeader,
} from "./inherited-pipe-paths.ts"

/** Fails until `check` holds; retried every poll interval, bounded. */
const eventually = (check: Effect.Effect<boolean>) =>
  Effect.timeout(
    Effect.retry(
      Effect.flatMap(check, (holds) =>
        holds ? Effect.void : Effect.fail("not yet" as const),
      ),
      Schedule.spaced(Duration.millis(pollMillis)),
    ),
    Duration.seconds(waitBoundSeconds),
  )

/**
 * Fails until `read` succeeds with a value, which it returns; a failed
 * `read` is retried as a missing value is, every poll interval, bounded.
 */
const eventuallySome = <A, E>(read: Effect.Effect<Option.Option<A>, E>) =>
  Effect.timeout(
    Effect.retry(
      Effect.flatMap(read, (found) => Effect.fromOption(found)),
      Schedule.spaced(Duration.millis(pollMillis)),
    ),
    Duration.seconds(waitBoundSeconds),
  )

/**
 * One process listing, decoded; fails when `ps` fails or its output does not
 * decode.
 */
const readListing = () =>
  Effect.flatMap(readProcesses(new LocalZone()), (text) =>
    Effect.fromResult(decodePs(text)),
  )

/**
 * The process group of `pid` in a decoded listing; none when the listing does
 * not show it.
 */
const groupIn = (rows: ReadonlyArray<ProcessRow>, pid: number) =>
  Option.map(
    Arr.findFirst(rows, (row) => row.pid === pid),
    (row) => row.pgid,
  )

/**
 * A listing that `ps` gave and that decoded, once it no longer shows
 * `pid`, the leader. A failed or undecodable listing is never taken as
 * the leader gone: it is retried.
 */
const leaderGoneListing = (pid: number) =>
  eventuallySome(
    Effect.map(readListing(), (rows) =>
      Option.isNone(groupIn(rows, pid)) ? Option.some(rows) : Option.none(),
    ),
  )

/**
 * The pid the descendant wrote to its started marker, once it is there and
 * whole.
 */
const descendantPid = (harness: Harness) =>
  Effect.sync(() =>
    existsSync(startedPathOf(harness))
      ? Option.filter(
          Num.parse(Str.trim(readFileSync(startedPathOf(harness), "utf8"))),
          (pid) => pid > 0,
        )
      : Option.none<number>(),
  )

/** Lets the descendant end; harmless when it already ended. */
export const release = (harness: Harness) =>
  Effect.sync(() => {
    writeFileSync(releasePathOf(harness), "")
  })

/**
 * Runs `use` over `harness`, releasing the descendant afterwards however `use`
 * ends.
 */
export const releasingAfter =
  (use: (harness: Harness) => Effect.Effect<void, unknown>) =>
  (harness: Harness) =>
    Effect.ensuring(use(harness), release(harness))

/**
 * Starts `implement` with the real leader, and returns once the leader has
 * exited while the descendant, in the leader's process group, is still
 * listed and unreleased, and the command has been watched for
 * `watchMillis`.
 */
export const leaderExited = (harness: Harness) =>
  Effect.gen(function* () {
    writeFileSync(descendantPathOf(harness), descendantScript(harness))
    yield* opened(harness)
    const started: Array<RunningClient> = []
    const command = yield* Effect.forkChild(
      implement(realLeader(harness, started), { waive: true }),
    )
    yield* eventually(
      Effect.sync(
        () =>
          Arr.isReadonlyArrayNonEmpty(started) ||
          command.pollUnsafe() !== undefined,
      ),
    )
    if (command.pollUnsafe() !== undefined)
      yield* Effect.die(command.pollUnsafe())
    const running = yield* Effect.fromOption(Arr.head(started))
    const descendant = yield* eventuallySome(descendantPid(harness))
    const withoutLeader = yield* leaderGoneListing(running.pid)
    expect(groupIn(withoutLeader, descendant)).toEqual(
      Option.some(running.pgid),
    )
    expect(existsSync(releasePathOf(harness))).toBe(false)
    expect(existsSync(donePathOf(harness))).toBe(false)
    yield* Effect.sleep(Duration.millis(watchMillis))
    expect(groupIn(yield* readListing(), descendant)).toEqual(
      Option.some(running.pgid),
    )
    return { command, running }
  })

/** Whether `fiber` has not finished yet. */
export const stillRunning = (fiber: Fiber.Fiber<unknown, unknown>) =>
  Effect.sync(() => Option.isNone(Option.fromNullishOr(fiber.pollUnsafe())))

/**
 * Whether the descendant has written its done marker, which it does just before
 * it ends.
 */
export const descendantDone = (harness: Harness) =>
  Effect.sync(() => existsSync(donePathOf(harness)))

/** What the descendant wrote in its done marker. */
export const doneText = (harness: Harness) =>
  Effect.sync(() => Str.trim(readFileSync(donePathOf(harness), "utf8")))
