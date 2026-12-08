// The holder's start is recorded before its command is sent (dogfood-26
// ruling 5, correction F3), with the real holder under Node: while the
// `started` callback runs, the command has not run; when the callback
// fails, the run fails as it did, the command never runs and the holder's
// group is killed. Counterexample: a request sent before the callback, so
// a `tl` killed in that window leaves a command whose group the log never
// names.
import { describe, expect, it } from "@effect/vitest"
import { Data, Duration, Effect } from "effect"
import { existsSync, mkdtempSync, openSync } from "node:fs"
import { tmpdir } from "node:os"
import { RunEnded } from "../../src/domain/test-holder.ts"
import { testLimits } from "../../src/domain/test-runs.ts"
import {
  runTestGroup,
  watchInterruptions,
} from "../../src/runtime/test-group.ts"
import type { GroupStart } from "../../src/runtime/test-group-types.ts"
import { node } from "../facade/tl-test-environment.ts"

/** `tl-test`'s holder script, as production starts it. */
const holderScript = `${import.meta.dirname}/../../src/runtime/test-holder.ts`

/** The callback's own failure. */
class AppendRefused extends Data.TaggedError("AppendRefused") {}

/** A run in a fresh directory whose command touches `ran` there. */
const startIn = (): { readonly start: GroupStart; readonly ran: string } => {
  const directory = mkdtempSync(`${tmpdir()}/tl-started-`)
  const ran = `${directory}/ran`
  return {
    ran,
    start: {
      node: node.path,
      holderScript,
      argv: ["/bin/sh", "-c", `touch '${ran}'`],
      cwd: directory,
      env: { PATH: "/usr/bin:/bin" },
      runDirectory: directory,
      outputDescriptor: openSync(`${directory}/output`, "w"),
      timeLimitSeconds: 10,
      graceAfterExitSeconds: testLimits.graceAfterExitSeconds,
      graceAtEndSeconds: testLimits.graceAtEndSeconds,
    },
  }
}

/** A callback that waits a second, then records whether `ran` exists. */
const lookingLater = (ran: string, seen: Array<boolean>) => () =>
  Effect.andThen(
    Effect.sleep(Duration.millis(1000)),
    Effect.sync(() => {
      seen.push(existsSync(ran))
    }),
  )

/** A callback that records the holder's pid and then fails. */
const refusing = (pids: Array<number>) => (pid: number) =>
  Effect.andThen(
    Effect.sync(() => pids.push(pid)),
    Effect.fail(new AppendRefused()),
  )

const runsAfterCallback = Effect.scoped(
  Effect.gen(function* () {
    const { start, ran } = startIn()
    const watch = yield* watchInterruptions
    const seen: Array<boolean> = []
    const ended = yield* runTestGroup(start, watch, lookingLater(ran, seen))
    expect(seen).toEqual([false])
    expect(ended).toBeInstanceOf(RunEnded)
    expect(existsSync(ran)).toBe(true)
  }),
)

const neverSent = Effect.scoped(
  Effect.gen(function* () {
    const { start, ran } = startIn()
    const watch = yield* watchInterruptions
    const pids: Array<number> = []
    const failure = yield* Effect.flip(
      runTestGroup(start, watch, refusing(pids)),
    )
    expect(failure).toEqual(new AppendRefused())
    expect(pids).toHaveLength(1)
    yield* Effect.sleep(Duration.millis(2000))
    expect(existsSync(ran)).toBe(false)
  }),
)

describe("the holder's start before its command (correction F3)", () => {
  it.live(
    "runs the command only after the callback has succeeded",
    () => runsAfterCallback,
    30_000,
  )
  it.live(
    "never sends the command when the callback fails",
    () => neverSent,
    30_000,
  )
})
