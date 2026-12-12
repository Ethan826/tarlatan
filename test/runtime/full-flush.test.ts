// Dogfood-38 ruling 2, the full flush and its fallback, through a real
// publish (`stateFilesWith`) over injected native calls. A successful
// `fcntl(fd, F_FULLFSYNC)` calls no fsync. An `fcntl` failing with ENOTSUP
// calls fsync on the same descriptor, the publish succeeds, and the first
// fallback writes one line naming the path, escaped, and the errno and
// saying it is falling back, a second fallback none, on the real stderr
// of a child that uses production's warning sink. A failing fallback
// fsync fails the publish as fsync did, and a first fallback that fails
// is still the one reported. A symbol that cannot be loaded fails the
// publish with `StateFileFailed` naming the loader's message, and calls
// no fallback.
// The fsync mechanism never calls the loader. Counterexamples: a
// swallowed load failure; a fallback on a load failure; a stderr line per
// fallback; the macOS mechanism calling fsync; no fallback on ENOTSUP.
// New behavior; at the base (v0.3.7) `full-flush.ts` does not exist, so
// the base run needs stubs of `src/runtime/full-flush.ts`,
// `full-flush-native.ts` and `stateFilesWith`.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import { fsyncFlushWith, fullFlushWith } from "../../src/runtime/full-flush.ts"
import { stateFilesWith } from "../../src/runtime/state-files.ts"
import {
  callsOver,
  enotsup,
  failingFsync,
  failingWith,
  fsyncFailingFirst,
  loadFailure,
  spying,
  stateFileFailureOf,
  succeeding,
  throwingLoad,
} from "./flush-spies.ts"
import { withScratch } from "./scratch-directory.ts"

const bytes = new TextEncoder().encode("flushed\n")

/** The descriptor of each recorded `fcntl`. */
const descriptorsOf = (
  fcntls: ReadonlyArray<{ readonly descriptor: number }>,
) => fcntls.map((call) => call.descriptor)

const fullFlushSucceeds = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(callsOver(() => succeeding))
    const files = stateFilesWith(fullFlushWith(spy.calls))
    yield* files.publish(`${dir}/a.txt`, bytes)
    yield* files.publish(`${dir}/b.txt`, bytes)
    expect(spy.fcntls.map((call) => call.command)).toEqual([51, 51, 51, 51])
    expect(spy.fsyncs).toEqual([])
    expect(spy.warned).toEqual([])
    expect(spy.loads).toEqual(["load"])
    expect(readFileSync(`${dir}/b.txt`, "utf8")).toBe("flushed\n")
  })

const fallsBackOnEnotsup = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(callsOver(() => failingWith(enotsup)))
    const files = stateFilesWith(fullFlushWith(spy.calls))
    yield* files.publish(`${dir}/a\nb.txt`, bytes)
    expect(readFileSync(`${dir}/a\nb.txt`, "utf8")).toBe("flushed\n")
    expect(spy.fcntls.map((call) => call.command)).toEqual([51, 51])
    expect(spy.fsyncs).toEqual(descriptorsOf(spy.fcntls))
    expect(spy.fsyncs).toHaveLength(2)
    // Gate mxjwh3kh-ye3ger F1 and F2: the notice says it is falling back,
    // and the line feed in the path is escaped, so the notice is one line.
    expect(spy.warned).toEqual([
      `tarlatan: F_FULLFSYNC failed on ${dir}/a\\u{a}b.txt.tmp (errno 45); ` +
        "falling back to fsync, which does not flush the drive's cache",
    ])
    expect(spy.warned.join("")).not.toContain("\n")
    yield* files.publish(`${dir}/b.txt`, bytes)
    expect(readFileSync(`${dir}/b.txt`, "utf8")).toBe("flushed\n")
    expect(spy.fsyncs).toEqual(descriptorsOf(spy.fcntls))
    expect(spy.fsyncs).toHaveLength(4)
    expect(spy.warned).toHaveLength(1)
  })

const fallbackFsyncFails = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(callsOver(() => failingWith(enotsup), failingFsync))
    const files = stateFilesWith(fullFlushWith(spy.calls))
    const failure = stateFileFailureOf(
      yield* Effect.exit(files.publish(`${dir}/a.txt`, bytes)),
    )
    expect(failure.path).toBe(`${dir}/a.txt`)
    expect(failure.reason).toMatch(/fsync/)
    expect(spy.fsyncs).toEqual(descriptorsOf(spy.fcntls))
    expect(spy.fsyncs).toHaveLength(1)
    expect(existsSync(`${dir}/a.txt`)).toBe(false)
  })

// Review mxjvnw55-k2rhra F2: the first fallback is reported before its
// fsync runs. A first fallback whose fsync fails still writes the line,
// naming its path and the F_FULLFSYNC errno, and fails the publish; the
// next fallback, whose fsync succeeds, writes none, so it is never
// reported as the first.
const failedFirstFallbackIsReported = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(
      callsOver(() => failingWith(enotsup), fsyncFailingFirst()),
    )
    const files = stateFilesWith(fullFlushWith(spy.calls))
    const failure = stateFileFailureOf(
      yield* Effect.exit(files.publish(`${dir}/a.txt`, bytes)),
    )
    expect(failure.path).toBe(`${dir}/a.txt`)
    expect(failure.reason).toMatch(/fsync/)
    expect(existsSync(`${dir}/a.txt`)).toBe(false)
    expect(spy.fsyncs).toEqual(descriptorsOf(spy.fcntls))
    expect(spy.fsyncs).toHaveLength(1)
    const firstLine = [
      `tarlatan: F_FULLFSYNC failed on ${dir}/a.txt.tmp (errno 45); ` +
        "falling back to fsync, which does not flush the drive's cache",
    ]
    expect(spy.warned).toEqual(firstLine)
    yield* files.publish(`${dir}/b.txt`, bytes)
    expect(readFileSync(`${dir}/b.txt`, "utf8")).toBe("flushed\n")
    expect(spy.fsyncs).toEqual(descriptorsOf(spy.fcntls))
    expect(spy.fsyncs).toHaveLength(3)
    expect(spy.warned).toEqual(firstLine)
  })

/** The child that flushes two files over production's warning sink. */
const noticeChild = `${import.meta.dirname}/fixtures/fallback-notice.ts`

/**
 * The time budget, in milliseconds, of the test that starts a Bun child:
 * one Bun start, which loads and transpiles the flush's modules and took
 * seconds under the load averages other sessions keep (as `main.test.ts`).
 */
const childMillis = 30_000

// Gate mxjwh3kh-ye3ger F3: the notice reaches the process's real stderr
// through production's warning sink, not a spy's record of it. A Bun child
// flushes two files through one full flush whose `fcntl` fails with
// ENOTSUP; its stderr is exactly one line, the first path escaped, and its
// stdout is empty. Counterexamples: a sink that writes nothing, writes to
// stdout, or writes a line per fallback; a path printed with its line feed.
const realStderrHasOneLine = (dir: string) =>
  Effect.sync(() => {
    const first = `${dir}/a\nb.txt`
    const result = spawnSync(
      process.execPath,
      [noticeChild, first, `${dir}/c.txt`],
      { encoding: "utf8" },
    )
    expect({
      error: result.error,
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
    }).toEqual({
      error: undefined,
      status: 0,
      stdout: "",
      stderr:
        `tarlatan: F_FULLFSYNC failed on ${dir}/a\\u{a}b.txt (errno 45); ` +
        "falling back to fsync, which does not flush the drive's cache\n",
    })
  })

const loadFails = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(callsOver(throwingLoad))
    const files = stateFilesWith(fullFlushWith(spy.calls))
    const failure = stateFileFailureOf(
      yield* Effect.exit(files.publish(`${dir}/a.txt`, bytes)),
    )
    expect(loadFailure).not.toBe("")
    expect(failure.path).toBe(`${dir}/a.txt`)
    expect(failure.reason).toBe(loadFailure)
    expect(spy.loads).toEqual(["load"])
    expect(spy.fsyncs).toEqual([])
    expect(spy.warned).toEqual([])
    expect(existsSync(`${dir}/a.txt`)).toBe(false)
    const again = stateFileFailureOf(
      yield* Effect.exit(files.publish(`${dir}/b.txt`, bytes)),
    )
    expect(again.reason).toBe(loadFailure)
    expect(spy.fsyncs).toEqual([])
  })

const fsyncNeverLoads = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(callsOver(throwingLoad))
    const files = stateFilesWith(fsyncFlushWith(spy.calls))
    yield* files.publish(`${dir}/a.txt`, bytes)
    expect(readFileSync(`${dir}/a.txt`, "utf8")).toBe("flushed\n")
    expect(spy.loads).toEqual([])
    expect(spy.fsyncs).toHaveLength(2)
    expect(spy.warned).toEqual([])
  })

describe("the full flush with fallback (dogfood-38 ruling 2)", () => {
  it.effect("calls fcntl(fd, 51) and no fsync when it succeeds", () =>
    withScratch(fullFlushSucceeds),
  )
  it.effect(
    "falls back to fsync on the same descriptor for ENOTSUP, publishes, " +
      "and writes one line for the first fallback only",
    () => withScratch(fallsBackOnEnotsup),
  )
  it.effect("fails the publish when the fallback fsync fails", () =>
    withScratch(fallbackFsyncFails),
  )
  it.effect(
    "reports a first fallback whose fsync fails, fails that publish, and " +
      "reports no later fallback",
    () => withScratch(failedFirstFallbackIsReported),
  )
  it.effect(
    "writes one escaped line on the process's real stderr across two " +
      "fallbacks, through production's warning sink",
    () => withScratch(realStderrHasOneLine),
    childMillis,
  )
  it.effect(
    "fails the publish, with no fallback, when the symbol cannot be loaded",
    () => withScratch(loadFails),
  )
})

describe("the fsync mechanism (dogfood-38 ruling 2)", () => {
  it.effect("flushes with fsync and never calls the native loader", () =>
    withScratch(fsyncNeverLoads),
  )
})
