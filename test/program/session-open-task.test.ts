// `session open`'s task rulings and check through the Program (dogfood-18
// owner rulings 4 and 14): the rulings in force copied as R1..Rn after
// `SessionOpened`, each with its source's spelling, id and digest, then
// `TaskReviewChecked`, in one batch; a later session ruling takes the next
// id and every ruling reaches the implement brief; the batch is today's
// when the path has no review and no ruling, whatever other paths hold;
// the task file is read once, whole, and refused when it is not a
// regular file.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema, String as Str } from "effect"
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import {
  RulingAdded,
  SessionOpened,
  TaskReviewChecked,
} from "../../src/domain/events.ts"
import { CloseKinds, Sha256 } from "../../src/domain/session.ts"
import { maxBriefBytes, NotARegularFile } from "../../src/domain/task-review.ts"
import { implement } from "../../src/program/implement.ts"
import { addRuling } from "../../src/program/rulings.ts"
import { closeSession, openSession } from "../../src/program/session.ts"
import {
  type InspectPath,
  inspectPath,
} from "../../src/runtime/file-presence.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import { versionOf } from "../runtime/store-version-fixtures.ts"
import {
  changes,
  digestA,
  intent,
  ruling,
} from "../features/task-ruling-fixtures.ts"
import {
  eventsOf,
  type Harness,
  logBatch,
  withHarness,
} from "./session-harness.ts"
import { append, tranche } from "./session-steps.ts"
import {
  digestNow,
  refusedUnchanged,
  resolved,
} from "./task-ruling-fixtures.ts"

/** The tags of the log batches the command appended, in order. */
const batches = (harness: Harness) =>
  Arr.filter(harness.trace, (entry) => entry.kind === "log")

/** Opens a session on `taskFile`, forgetting the trace before it. */
const openOn = (harness: Harness, taskFile: string = harness.taskFile) =>
  Effect.suspend(() => {
    harness.trace.length = 0
    return openSession(harness.context, { tranche, taskFile })
  })

const copiedInOneBatch = (harness: Harness) =>
  Effect.gen(function* () {
    const path = resolved(harness.taskFile)
    const upper = Str.toUpperCase(path)
    yield* append(harness, [
      ruling({ id: 1, path, text: "First." }),
      ruling({ id: 2, path, digest: digestA, supersedes: 1, text: "Second." }),
      ruling({
        id: 3,
        path: upper,
        digest: digestNow(harness.taskFile),
        text: "Third.\nTwo lines.",
      }),
    ])
    const link = `${harness.dir}/link.md`
    symlinkSync(harness.taskFile, link)
    yield* openOn(harness, link)
    expect(batches(harness)).toMatchObject([
      logBatch(
        "SessionOpened",
        "RulingAdded",
        "RulingAdded",
        "TaskReviewChecked",
        "SnapshotKept",
        "Approved",
      ),
    ])
    const copies = Arr.filter(yield* eventsOf(harness), Schema.is(RulingAdded))
    expect(
      Arr.map(copies, (copy) => [
        copy.rulingId,
        copy.text,
        copy.supersedes,
        copy.fromTaskRuling,
      ]),
    ).toEqual([
      [
        "R1",
        "Second.",
        Option.none(),
        Option.some({ taskPath: path, rulingId: "T2", taskSha256: digestA }),
      ],
      [
        "R2",
        "Third.\nTwo lines.",
        Option.none(),
        Option.some({
          taskPath: upper,
          rulingId: "T3",
          taskSha256: digestNow(harness.taskFile),
        }),
      ],
    ])
    const added = yield* addRuling(harness.context, {
      text: "Fourth.",
      supersedes: Option.none(),
    })
    expect(added.rulingId).toBe("R3")
    yield* implement(harness.context, { waive: false })
    const brief = harness.client.launches[0]?.argv[2] ?? ""
    expect(brief).toContain(
      "## Owner rulings\n\nR1: Second.\n\nR2: Third.\nTwo lines.\n\nR3: Fourth.\n\n## What to do",
    )
  })

const todaysBatchAtTwo = (harness: Harness) =>
  Effect.gen(function* () {
    yield* openOn(harness)
    yield* addRuling(harness.context, {
      text: "A session ruling.",
      supersedes: Option.none(),
    })
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "Again.",
    })
    expect(yield* versionOf(`${harness.dir}/log.sqlite`)).toBe(2)
    yield* openOn(harness)
    expect(batches(harness)).toMatchObject([
      logBatch("SessionOpened", "SnapshotKept", "Approved"),
    ])
    expect(yield* versionOf(`${harness.dir}/log.sqlite`)).toBe(2)
    expect(harness.warned).toEqual([])
  })

const todaysBatchOtherPath = (harness: Harness) =>
  Effect.gen(function* () {
    const other = `${harness.dir}/other.md`
    writeFileSync(other, "Add a greeting.\n")
    yield* append(harness, [
      ruling({ id: 1, path: resolved(other) }),
      intent({ op: "op-1", path: resolved(other), digest: digestNow(other) }),
    ])
    expect(yield* versionOf(`${harness.dir}/log.sqlite`)).toBe(3)
    yield* openOn(harness)
    expect(batches(harness)).toMatchObject([
      logBatch("SessionOpened", "SnapshotKept", "Approved"),
    ])
  })

const checkedFor =
  (seed: (harness: Harness) => ReturnType<typeof append>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* seed(harness)
      yield* openOn(harness)
      const checks = Arr.filter(
        yield* eventsOf(harness),
        Schema.is(TaskReviewChecked),
      )
      expect(
        Arr.map(checks, (check) => [check.review, check.unsettled]),
      ).toEqual([[Option.none(), []]])
      expect(harness.warned).toEqual(["task review: no usable review"])
    })

/**
 * Finding F2 of review mx91aujk-ihnyle: two usable reviews of the path at
 * the session's digest, their intents appended in the order `intents` and
 * their records in the order `records`. The appended check must name the
 * review recorded last, the second of `records`, and list that review's
 * finding as unsettled. Run with the records in the intents' opposite
 * order and in the same order, so selecting by either intent names the
 * wrong review in one of the runs.
 */
const laterRecordChecked =
  (intents: readonly [string, string], records: readonly [string, string]) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const spec = (op: string) => ({
        op,
        path: resolved(harness.taskFile),
        digest: digestNow(harness.taskFile),
      })
      const recordOf = (op: string) =>
        Arr.drop(changes(spec(op), [`${op}-only`]), 1)
      const expected = records[1]
      yield* append(harness, [
        intent(spec(intents[0])),
        intent(spec(intents[1])),
        ...recordOf(records[0]),
        ...recordOf(expected),
      ])
      yield* openOn(harness)
      const checks = Arr.filter(
        yield* eventsOf(harness),
        Schema.is(TaskReviewChecked),
      )
      expect(
        Arr.map(checks, (check) => [
          Option.map(check.review, (review) => review.opId),
          check.unsettled,
        ]),
      ).toEqual([[Option.some(expected), [`${expected}:${expected}-only`]]])
    })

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

describe("session open's task rulings", () => {
  it.effect(
    "copies the rulings in force as R1..Rn with their provenance, then the check, in one batch",
    () => withHarness({}, copiedInOneBatch),
  )
})

describe("session open's recorded check with two usable reviews at the digest", () => {
  it.effect(
    "names the one recorded last when the records come in the intents' opposite order",
    () =>
      withHarness({}, laterRecordChecked(["op-1", "op-2"], ["op-2", "op-1"])),
  )
  it.effect(
    "names the one recorded last when the records come in the intents' order",
    () =>
      withHarness({}, laterRecordChecked(["op-1", "op-2"], ["op-1", "op-2"])),
  )
})

describe("session open's batch without task history", () => {
  it.effect(
    "is today's on a log at 2 with no task history, which stays at 2",
    () => withHarness({}, todaysBatchAtTwo),
  )
  it.effect(
    "is today's on a log at 3 whose task history is another path's",
    () => withHarness({}, todaysBatchOtherPath),
  )
  it.effect(
    "records the check when the path's only history is one task ruling",
    () =>
      withHarness(
        {},
        checkedFor((harness) =>
          append(harness, [
            ruling({ id: 1, path: resolved(harness.taskFile) }),
          ]),
        ),
      ),
  )
  it.effect(
    "records the check when the path's only history is one incomplete review",
    () =>
      withHarness(
        {},
        checkedFor((harness) =>
          append(harness, [
            intent({
              op: "op-1",
              path: resolved(harness.taskFile),
              digest: digestNow(harness.taskFile),
            }),
          ]),
        ),
      ),
  )
})

describe("session open's task file", () => {
  it.effect(
    "reads a file larger than the task review's cap whole, once, and checks and publishes those bytes",
    () => withHarness({}, wholeFileReadOnce),
  )
  it.effect(
    "refuses a missing path and a directory, appending, publishing and keeping nothing",
    () => withHarness({}, notRegularRefused),
  )
})
