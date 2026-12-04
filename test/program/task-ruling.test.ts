// `task ruling add` through the Program (dogfood-18 owner ruling 1): ids
// `T1`, `T2`, ... per resolved path, never project-wide or by digest; the
// digest of the file at each add; a relative path, a link and another
// letter case of the same file continuing its count, each ruling keeping
// its spelling; `--supersedes` judged within the path, a refusal leaving
// the log as it was and the next id unchanged; a file larger than the task
// review's cap read whole; a missing path and a directory refused.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { TextEncoder } from "node:util"
import { TaskRulingAdded } from "../../src/domain/events.ts"
import { TaskRulingId } from "../../src/domain/ids.ts"
import { maxBriefBytes, NotARegularFile } from "../../src/domain/task-review.ts"
import {
  TaskRulingSupersededAlready,
  TaskRulingUnknown,
} from "../../src/domain/task-rulings.ts"
import type { InspectPath } from "../../src/runtime/file-presence.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  digestNow,
  refusedUnchanged,
  resolved,
  ruled,
} from "./task-ruling-fixtures.ts"

const t = (n: number) => TaskRulingId.make(`T${String(n)}`)

/** The task rulings in the log, in order. */
const rulingsIn = (harness: Harness) =>
  Effect.map(eventsOf(harness), Arr.filter(Schema.is(TaskRulingAdded)))

const perPathIds = (harness: Harness) =>
  Effect.gen(function* () {
    const twin = `${harness.dir}/twin.md`
    writeFileSync(twin, "Add a greeting.\n")
    const first = yield* ruled(harness)
    expect([first.rulingId, first.taskPath, first.taskSha256]).toEqual([
      t(1),
      resolved(harness.taskFile),
      digestNow(harness.taskFile),
    ])
    writeFileSync(harness.taskFile, "Add a greeting, in English.\n")
    const second = yield* ruled(harness)
    expect([second.rulingId, second.taskSha256]).toEqual([
      t(2),
      digestNow(harness.taskFile),
    ])
    expect(second.taskSha256).not.toBe(first.taskSha256)
    const other = yield* ruled(harness, { taskFile: twin })
    expect([other.rulingId, other.taskPath, other.taskSha256]).toEqual([
      t(1),
      resolved(twin),
      first.taskSha256,
    ])
  })

/**
 * `path`, absolute, written relative to the working directory: up to the root,
 * then down to it.
 */
const relativeToHere = (path: string) =>
  `${"../".repeat(
    resolve(".")
      .split("/")
      .filter((part) => part !== "").length,
  )}${path.slice(1)}`

const relativeContinues = (harness: Harness) =>
  Effect.gen(function* () {
    yield* ruled(harness)
    const added = yield* ruled(harness, {
      taskFile: relativeToHere(harness.taskFile),
    })
    expect([added.rulingId, added.taskPath]).toEqual([
      t(2),
      resolved(harness.taskFile),
    ])
  })

const linkContinues = (harness: Harness) =>
  Effect.gen(function* () {
    yield* ruled(harness)
    const link = `${harness.dir}/link.md`
    symlinkSync(harness.taskFile, link)
    const added = yield* ruled(harness, { taskFile: link })
    expect([added.rulingId, added.taskPath]).toEqual([
      t(2),
      resolved(harness.taskFile),
    ])
  })

/**
 * Another letter case of one file, through an injected resolver that keeps
 * both spellings and returns the bytes for each: on Linux the second
 * spelling of one file does not exist.
 */
const letterCaseContinues = (harness: Harness) =>
  Effect.gen(function* () {
    const bytes = new TextEncoder().encode("Add a greeting.\n")
    const keepingSpelling: InspectPath = (path) =>
      Effect.succeed({ path, bytes: Option.some(bytes) })
    const lower = "/owner/tasks/task.md"
    const upper = "/owner/tasks/TASK.md"
    yield* ruled(harness, { taskFile: lower }, keepingSpelling)
    const added = yield* ruled(harness, { taskFile: upper }, keepingSpelling)
    expect([added.rulingId, added.taskPath]).toEqual([t(2), upper])
    expect(
      Arr.map(yield* rulingsIn(harness), (ruling) => ruling.taskPath),
    ).toEqual([lower, upper])
  })

const supersedesWithinPath = (harness: Harness) =>
  Effect.gen(function* () {
    const twin = `${harness.dir}/twin.md`
    writeFileSync(twin, "Another task.\n")
    yield* ruled(harness, { taskFile: twin })
    yield* ruled(harness, { taskFile: twin })
    yield* ruled(harness)
    const retiring = yield* ruled(harness, { supersedes: Option.some(t(1)) })
    expect([retiring.rulingId, retiring.supersedes]).toEqual([
      t(2),
      Option.some(t(1)),
    ])
    yield* refusedUnchanged(
      harness,
      ruled(harness, { supersedes: Option.some(t(1)) }),
      Schema.is(TaskRulingSupersededAlready),
    )
    yield* refusedUnchanged(
      harness,
      ruled(harness, { supersedes: Option.some(t(9)) }),
      Schema.is(TaskRulingUnknown),
    )
    const third = yield* ruled(harness)
    expect(third.rulingId).toBe(t(3))
  })

const onlyOtherPath = (harness: Harness) =>
  Effect.gen(function* () {
    const twin = `${harness.dir}/twin.md`
    writeFileSync(twin, "Another task.\n")
    yield* ruled(harness, { taskFile: twin })
    yield* refusedUnchanged(
      harness,
      ruled(harness, { supersedes: Option.some(t(1)) }),
      Schema.is(TaskRulingUnknown),
    )
    expect((yield* ruled(harness)).rulingId).toBe(t(1))
  })

const largeFileWhole = (harness: Harness) =>
  Effect.gen(function* () {
    writeFileSync(harness.taskFile, "x".repeat(maxBriefBytes + 1000))
    const added = yield* ruled(harness)
    expect(added.taskSha256).toBe(digestNow(harness.taskFile))
  })

const notRegularRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const directory = `${harness.dir}/a-directory`
    mkdirSync(directory)
    yield* refusedUnchanged(
      harness,
      ruled(harness, { taskFile: `${harness.dir}/missing.md` }),
      Schema.is(NotARegularFile),
    )
    yield* refusedUnchanged(
      harness,
      ruled(harness, { taskFile: directory }),
      Schema.is(NotARegularFile),
    )
  })

describe("task ruling add's ids and paths", () => {
  it.effect(
    "numbers per resolved path at each add's digest, a second path with " +
      "the same bytes from T1",
    () => withHarness({}, perPathIds),
  )
  it.effect("continues the count through a relative path", () =>
    withHarness({}, relativeContinues),
  )
  it.effect("continues the count through a link", () =>
    withHarness({}, linkContinues),
  )
  it.effect(
    "continues the count through another letter case, each ruling " +
      "keeping its spelling",
    () => withHarness({}, letterCaseContinues),
  )
})

describe("task ruling add's --supersedes", () => {
  it.effect(
    "retires a ruling once; a second supersession and an unknown id are " +
      "refused and the next id is unchanged",
    () => withHarness({}, supersedesWithinPath),
  )
  it.effect("refuses a T1 that exists only for another path", () =>
    withHarness({}, onlyOtherPath),
  )
})

describe("task ruling add's task file", () => {
  it.effect("reads a file larger than the task review's cap whole", () =>
    withHarness({}, largeFileWhole),
  )
  it.effect("refuses a missing path and a directory, appending nothing", () =>
    withHarness({}, notRegularRefused),
  )
})
