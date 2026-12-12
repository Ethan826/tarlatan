// Dogfood-38 ruling 4, through real record-producing entry points (task
// review F7 and F8). Order: `implement`'s handoff publication
// (attempt-run.ts) flushes the temporary file while the final name is
// absent, then renames, then flushes the directory, which by then lists
// the final name and no temporary one, and only then appends the batch
// whose `ReportRecorded` names the handoff. Failures: when the flush
// fails, by a failing fallback fsync or by a symbol that cannot be
// loaded, `session open`'s publication of the task copy fails with
// `StateFileFailed` and the `SessionOpened` that would name the copy is
// not appended; with an ENOTSUP fallback the open succeeds and the record
// is appended. Counterexamples: a test that calls publish then append
// itself; an append before the directory flush; the naming record
// appended after a failed flush. The order is a regression guard (it
// holds at the base, where the flush is fsync); the failures are new
// behavior.
//
// The base run (v0.3.7) needs stubs, and the order guard's must preserve
// the base's behavior while letting the observer see it (gate
// mxjyz4io-rtrfvn F4). The adapter: `src/runtime/full-flush.ts` exports
// `Flush` and `fsyncFlush` as `(descriptor) => fsyncSync(descriptor)`,
// with `fullFlushWith` a stub; `stateFilesWith(flush)` is v0.3.7's
// `stateFiles` with its two `fsyncSync` calls, the temporary file's (its
// path) and the directory's (the directory's path), each replaced by
// `flush(descriptor, path)` and nothing else changed, so both flushes
// reach `steppingFlush` in v0.3.7's order and each still runs plain
// fsync. A stub that discards `flush` leaves the guard nothing to observe
// and fails it at its first assertion. `full-flush-native.ts` is a stub.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { readdirSync, existsSync } from "node:fs"
import {
  ReportRecorded,
  SessionOpened,
} from "../../src/domain/session-events.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { openSession } from "../../src/program/session-open.ts"
import {
  type Flush,
  type FlushCalls,
  fsyncFlush,
  fullFlushWith,
} from "../../src/runtime/full-flush.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { stateFilesWith } from "../../src/runtime/state-files.ts"
import {
  callsOver,
  enotsup,
  failingFsync,
  failingWith,
  loadFailure,
  spying,
  throwingLoad,
} from "../runtime/flush-spies.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened, tranche } from "./session-steps.ts"

/** The names in `directory` that belong to a handoff, sorted. */
const handoffNames = (directory: string) =>
  readdirSync(directory)
    .filter((name) => name.includes(".handoff.md"))
    .sort()
    .join(",")

/**
 * A flush that records each call in `steps` before it flushes with
 * fsync: a temporary file with whether its final name exists yet, a
 * directory with the handoff names it lists.
 */
const steppingFlush =
  (steps: Array<string>): Flush =>
  (descriptor, path) => {
    steps.push(
      path.endsWith(".tmp")
        ? `file ${path} final=${String(existsSync(path.slice(0, -4)))}`
        : `directory ${path} handoffs=${handoffNames(path)}`,
    )
    fsyncFlush(descriptor, path)
  }

/**
 * The harness's context publishing through `flush`, each append recorded
 * in `steps`, before it runs, with the handoff every `ReportRecorded` in
 * it names.
 */
const steppingContext = (
  harness: Harness,
  flush: Flush,
  steps: Array<string>,
): SessionContext => {
  const { capabilities } = harness.context
  return {
    ...harness.context,
    capabilities: {
      ...capabilities,
      stateFiles: stateFilesWith(flush),
      log: {
        readFrom: capabilities.log.readFrom,
        append: (expected, events) => {
          steps.push(
            ["append"]
              .concat(
                events
                  .filter(Schema.is(ReportRecorded))
                  .map((report) => `names ${report.handoffPath}`),
              )
              .join(" "),
          )
          return capabilities.log.append(expected, events)
        },
      },
    },
  }
}

const handoffOrder = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const steps: Array<string> = []
    const context = steppingContext(harness, steppingFlush(steps), steps)
    yield* implement(context, { waive: false })
    const report = yield* Effect.fromOption(
      Arr.head(yield* eventsWhere(harness, Schema.is(ReportRecorded))),
    )
    const handoff = report.handoffPath
    const directory = handoff.slice(0, handoff.lastIndexOf("/"))
    const name = handoff.slice(handoff.lastIndexOf("/") + 1)
    const file = steps.indexOf(`file ${handoff}.tmp final=false`)
    expect(file).toBeGreaterThan(-1)
    expect(steps[file + 1]).toBe(`directory ${directory} handoffs=${name}`)
    const naming = steps.indexOf(`append names ${handoff}`)
    expect(naming).toBeGreaterThan(file + 1)
    const namings = steps.filter((step) => step.includes(`names ${handoff}`))
    expect(namings).toEqual([`append names ${handoff}`])
    expect(existsSync(handoff)).toBe(true)
  })

/** `session open` over the harness with its publishes flushed by `flush`. */
const openedThrough = (harness: Harness, flush: Flush) =>
  Effect.exit(
    openSession(
      {
        ...harness.context,
        capabilities: {
          ...harness.context.capabilities,
          stateFiles: stateFilesWith(flush),
        },
      },
      { tranche, taskFile: harness.taskFile },
    ),
  )

/** The `SessionOpened` records in the log. */
const sessionsOpened = (harness: Harness) =>
  eventsWhere(harness, Schema.is(SessionOpened))

const failedFlushAppendsNothing =
  (calls: FlushCalls, reason: RegExp, fallbacks: number) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const spy = spying(calls)
      const exit = yield* openedThrough(harness, fullFlushWith(spy.calls))
      const error = Exit.isFailure(exit)
        ? Exit.findErrorOption(exit)
        : Option.none()
      expect(Option.exists(error, Schema.is(StateFileFailed))).toBe(true)
      const failed = Option.filter(error, Schema.is(StateFileFailed))
      const reasons = Option.map(failed, (failure) => failure.reason)
      expect(Option.exists(reasons, (text) => reason.test(text))).toBe(true)
      expect(spy.loads).toEqual(["load"])
      expect(spy.fsyncs).toHaveLength(fallbacks)
      expect(yield* sessionsOpened(harness)).toEqual([])
    })

const fallbackStillAppends = (harness: Harness) =>
  Effect.gen(function* () {
    const spy = spying(callsOver(() => failingWith(enotsup)))
    const exit = yield* openedThrough(harness, fullFlushWith(spy.calls))
    const outcome = Exit.isSuccess(exit) ? "opened" : Exit.findErrorOption(exit)
    expect(outcome).toBe("opened")
    const sessions = yield* sessionsOpened(harness)
    expect(sessions).toHaveLength(1)
    expect(spy.warned).toEqual([
      `tarlatan: F_FULLFSYNC failed on ${sessions[0]?.taskPath ?? ""}.tmp ` +
        "(errno 45); falling back to fsync, which does not flush the " +
        "drive's cache",
    ])
    expect(spy.fsyncs).toEqual(spy.fcntls.map((call) => call.descriptor))
  })

/** {@link loadFailure} as a pattern matching exactly that message. */
const loadFailurePattern = new RegExp(
  `^${loadFailure.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
)

describe("an attempt's handoff publication (dogfood-38 ruling 4)", () => {
  it.effect(
    "flushes the file, renames, flushes the directory, then appends the " +
      "record naming it",
    () => withHarness({}, handoffOrder),
  )
})

describe("a failed flush and the record naming the file (ruling 4)", () => {
  it.effect("appends no SessionOpened when the fallback fsync fails", () =>
    withHarness(
      {},
      failedFlushAppendsNothing(
        callsOver(() => failingWith(enotsup), failingFsync),
        /fsync/,
        1,
      ),
    ),
  )
  it.effect(
    "appends no SessionOpened, and falls back to nothing, when the " +
      "symbol cannot be loaded",
    () =>
      withHarness(
        {},
        failedFlushAppendsNothing(
          callsOver(throwingLoad),
          loadFailurePattern,
          0,
        ),
      ),
  )
  it.effect(
    "opens the session, with one stderr line, when F_FULLFSYNC is not " +
      "supported",
    () => withHarness({}, fallbackStillAppends),
  )
})
