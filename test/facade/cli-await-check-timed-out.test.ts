// `tl await <checkOpId>` through the CLI's `main` (dogfood-35 ruling 4,
// task review F5): over a log holding a check whose command timed out and
// that ended `Failed`, it exits 0 and prints exactly `{_tag: "CheckEnded",
// opId, outcome: {_tag: "NotRun", reason: "TimedOut"}}`, no entries, and
// takes no listing first (new behavior, failing on the base, which prints
// `Failed`). A check with no timeout prints `Failed` (regression guard). An
// `await --timeout 1` on a check that still runs, its launcher this live
// process and a `TimedOut` entry already recorded, exits 1 with stdout
// empty and `AwaitTimedOut` on stderr, as before (regression guard, live:
// it takes real listings). Counterexamples: the recorded outcome printed;
// entries added; a settled timeout told apart from a wait's by nothing.
import { describe, expect, it } from "@effect/vitest"
import { Console, Effect, Option } from "effect"
import { mkdirSync } from "node:fs"
import { Failed } from "../../src/domain/check-endings.ts"
import { LogPosition } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { LauncherRecorded, UtcZone } from "../../src/domain/launcher.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { main } from "../../src/facade/cli.ts"
import { utcStartOf } from "../../src/format/utc-start.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import {
  endedWith,
  entryOf,
  one,
  timedOut,
  zero,
} from "../features/check-timed-out-fixtures.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import { capturing } from "../program/production-harness-run.ts"
import { configIn, withDirectory } from "./status-read-only-fixtures.ts"

/** How long the log here waits for a lock, in milliseconds. */
const busyMillis = 50

/** A launcher of `ck-1` that no listing is taken for. */
const recordedLauncher = new LauncherRecorded({
  opId: OpId.make("ck-1"),
  pid: 600,
  startedAt: Option.some(990),
})

/** This process as the launcher of `ck-1`, its start from a UTC listing. */
const ownLauncher = Effect.map(
  readProcesses(new UtcZone()),
  (listing) =>
    new LauncherRecorded({
      opId: OpId.make("ck-1"),
      pid: process.pid,
      startedAt: utcStartOf(listing, process.pid),
    }),
)

/**
 * A valid configuration over `dir` whose log holds the session's open,
 * check `ck-1` on `treeA`, `launcher`, its setup's exit 0, its command
 * ended with `last`, and `after`.
 */
const loggedCheck = (
  dir: string,
  launcher: LauncherRecorded,
  last: typeof one | typeof timedOut,
  after: ReadonlyArray<ProjectEvent>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      mkdirSync(`${dir}/state`)
      const log = yield* openProjectLog(`${dir}/state/log.sqlite`, busyMillis)
      yield* log.append(LogPosition.make(0), [
        opened(),
        intendedOn("ck-1", treeA),
        launcher,
        entryOf("ck-1", 0, zero, "setup"),
        entryOf("ck-1", 1, last, "test"),
        ...after,
      ])
      return configIn(dir, `${dir}/state`)
    }),
  )

/** Runs `main` with `await` and `words`, keeping what it prints. */
const awaited = (configPath: string, ...words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main(["--config", configPath, "await", ...words], {}),
      Console.Console,
      capturing(out, err),
    )
    return { status, out, err }
  })

/** The end `await` prints for `ck-1` with `outcome`, parsed. */
const printedEnd = (outcome: object) => ({
  _tag: "CheckEnded",
  opId: "ck-1",
  outcome,
})

const settledTimeout = (dir: string) =>
  Effect.gen(function* () {
    const ended = [endedWith("ck-1", new Failed())]
    const config = yield* loggedCheck(dir, recordedLauncher, timedOut, ended)
    const result = yield* awaited(config, "ck-1")
    expect([result.status, result.err]).toEqual([0, []])
    expect(JSON.parse(result.out.join("\n"))).toEqual(
      printedEnd({ _tag: "NotRun", reason: "TimedOut" }),
    )
  })

const settledFailure = (dir: string) =>
  Effect.gen(function* () {
    const ended = [endedWith("ck-1", new Failed())]
    const config = yield* loggedCheck(dir, recordedLauncher, one, ended)
    const result = yield* awaited(config, "ck-1")
    expect([result.status, result.err]).toEqual([0, []])
    expect(JSON.parse(result.out.join("\n"))).toEqual(
      printedEnd({ _tag: "Failed" }),
    )
  })

const runningTimeout = (dir: string) =>
  Effect.gen(function* () {
    const launcher = yield* ownLauncher
    expect(Option.isSome(launcher.startedAt)).toBe(true)
    const config = yield* loggedCheck(dir, launcher, timedOut, [])
    const result = yield* awaited(config, "ck-1", "--timeout", "1")
    expect([result.status, result.out]).toEqual([1, []])
    expect(JSON.parse(result.err.join("\n"))).toMatchObject({
      _tag: "AwaitTimedOut",
      opId: "ck-1",
      timeoutSeconds: 1,
      launcher: { _tag: "LauncherAlive" },
    })
  })

describe("await on a timed-out check through the CLI (dogfood-35)", () => {
  it.effect("prints NotRun(TimedOut) with exit 0 once the check ended", () =>
    withDirectory(settledTimeout),
  )
  it.effect("prints Failed with exit 0 for a check with no timeout", () =>
    withDirectory(settledFailure),
  )
  it.live("exits 1 with AwaitTimedOut while the check still runs", () =>
    withDirectory(runningTimeout),
  )
})
