// `session open` reads the task file once and whole, even one larger than the
// task review reads, and a missing path or a directory refuses without
// appending, publishing or keeping anything.
// Split from session-open-task.test.ts; its full header is in
// session-open-task-rulings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import { SessionOpened, TaskReviewChecked } from "../../src/domain/events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { maxBriefBytes, NotARegularFile } from "../../src/domain/task-review.ts"
import { openSession } from "../../src/program/session-open.ts"
import {
  type InspectPath,
  inspectPath,
} from "../../src/runtime/file-presence.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { ruling } from "../features/task-ruling-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, tranche } from "./session-steps.ts"
import { refusedUnchanged, resolved } from "./task-ruling-fixtures.ts"
import { openOn } from "./session-open-task-fixtures.ts"

/**
 * Finding F3 of review mx90rkny-dpies1: the task is read once. The
 * injected inspection records each call and answers the file's real
 * bytes, larger than the task review's cap, on the first call and other
 * bytes on any later one; a seeded ruling makes the check be recorded, so
 * the check's digest, the session's digest and the published copy must
 * all be the first bytes'. Reading once to check and again to publish
 * fails here. Finding F2 of review mx922cdl-ofhv37: the first inspection
 * also rewrites the file on disk with the other bytes, so a second read
 * through any other reader (the state files' `read`, say) publishes or
 * digests them and fails here too.
 */
const wholeFileReadOnce = (harness: Harness) =>
  Effect.gen(function* () {
    writeFileSync(harness.taskFile, "x".repeat(maxBriefBytes + 1000))
    const first = readFileSync(harness.taskFile)
    const later = new TextEncoder().encode("Other bytes on a second read.\n")
    const calls: Array<readonly [string, number | undefined]> = []
    const rewriteOnDisk = () =>
      Effect.sync(() => {
        writeFileSync(harness.taskFile, later)
      })
    const counting: InspectPath = (path, maxBytes) => {
      calls.push([path, maxBytes])
      return Arr.length(calls) === 1
        ? Effect.tap(inspectPath(path, maxBytes), rewriteOnDisk)
        : Effect.map(inspectPath(path, maxBytes), (inspected) => ({
            ...inspected,
            bytes: Option.some(later),
          }))
    }
    yield* append(harness, [
      ruling({ id: 1, path: resolved(harness.taskFile) }),
    ])
    const context = {
      ...harness.context,
      capabilities: { ...harness.context.capabilities, inspectPath: counting },
    }
    const opened = yield* openSession(context, {
      tranche,
      taskFile: harness.taskFile,
    })
    const firstDigest = Sha256.make(sha256Of(first))
    expect(calls).toEqual([[harness.taskFile, undefined]])
    expect(opened.taskSha256).toBe(firstDigest)
    expect(readFileSync(opened.taskPath)).toEqual(first)
    const checks = Arr.filter(
      yield* eventsOf(harness),
      Schema.is(TaskReviewChecked),
    )
    expect(Arr.map(checks, (check) => check.taskSha256)).toEqual([firstDigest])
    expect(Schema.is(SessionOpened)(opened)).toBe(true)
  })

const notRegularRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const directory = `${harness.dir}/a-directory`
    mkdirSync(directory)
    yield* refusedUnchanged(
      harness,
      openOn(harness, `${harness.dir}/missing.md`),
      Schema.is(NotARegularFile),
    )
    yield* refusedUnchanged(
      harness,
      openOn(harness, directory),
      Schema.is(NotARegularFile),
    )
    expect(harness.keeperCalls).toEqual([])
    expect(harness.trace).toEqual([])
  })

describe("session open's task file", () => {
  it.effect(
    "reads a file larger than the task review's cap whole, once, and " +
      "checks and publishes those bytes",
    () => withHarness({}, wholeFileReadOnce),
  )
  it.effect(
    "refuses a missing path and a directory, appending, publishing and " +
      "keeping nothing",
    () => withHarness({}, notRegularRefused),
  )
})
