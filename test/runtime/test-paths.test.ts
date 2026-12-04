// The files of a `tl-test` run on disk (C1, A9; dogfood-10 rulings 4 and
// 12): links anywhere on a file's path are refused, inside or outside the
// worktree, a FIFO and a directory are not regular files and the FIFO is
// never opened (opening it would hang this test), and the output file's
// opener refuses a planted link or FIFO without touching what is there.
// Each refusal has the same tree with real entries beside it, accepted.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Result } from "effect"
import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { TextEncoder } from "node:util"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import {
  openOutputFile,
  readOutputTail,
} from "../../src/runtime/test-output.ts"
import {
  inspectTestFile,
  inspectTestFileWith,
  type PathEntry,
  type PathProbe,
} from "../../src/runtime/test-paths.ts"
import { writeUnder } from "../facade/tl-test-harness.ts"
import { recordingProbe } from "./test-path-probes.ts"

/** A fresh directory with a worktree and an outside directory, both real paths. */
const makeRoot = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tl-test-paths-`))
  mkdirSync(`${root}/worktree`)
  mkdirSync(`${root}/outside`)
  return { root, worktree: `${root}/worktree`, outside: `${root}/outside` }
}

/** Makes a FIFO at `path` with the system's mkfifo. */
const makeFifo = (path: string) => {
  expect(spawnSync("mkfifo", [path], { encoding: "utf8" }).status).toBe(0)
}

/** The refusal's reason, or "accepted", from `check`. */
const reasonOf = (check: Effect.Effect<void, { readonly reason: string }>) =>
  Effect.map(Effect.result(check), (result) =>
    Result.match(result, {
      onSuccess: () => "accepted",
      onFailure: (refused) => refused.reason,
    }),
  )

/** The refusal's reason, or "accepted", on the disk. */
const inspected = (worktree: string, path: string) =>
  reasonOf(inspectTestFile(worktree, path))

/** A probe over a model: lstat finds `entries` by path, realpath maps a path through `realPaths`. */
const modelProbe = (
  entries: Readonly<Record<string, PathEntry>>,
  realPaths: Readonly<Record<string, string>>,
  calls: Array<string>,
): PathProbe => ({
  entryAt: (path) => {
    calls.push(path)
    return Option.fromNullishOr(entries[path])
  },
  realPath: (path) => Option.fromNullishOr(realPaths[path]),
})

/** The realpath calls among a recording probe's calls. */
const realpathCalls = (calls: ReadonlyArray<string>) =>
  calls.filter((call) => call.startsWith("realpath "))

const directory: PathEntry = { link: false, directory: true, file: false }
const regular: PathEntry = { link: false, directory: false, file: true }

describe("inspectTestFile (C1)", () => {
  it.effect(
    "refuses a path through a link to a directory outside, and accepts the real directory",
    () =>
      Effect.gen(function* () {
        const { worktree, outside } = makeRoot()
        writeUnder(outside, "a.test.ts", "")
        mkdirSync(`${worktree}/test`)
        symlinkSync(outside, `${worktree}/test/link`)
        writeUnder(worktree, "test/real/a.test.ts", "")
        expect(yield* inspected(worktree, "test/link/a.test.ts")).toBe(
          TestRefusalReasons.LinkOnPath,
        )
        expect(yield* inspected(worktree, "test/real/a.test.ts")).toBe(
          "accepted",
        )
      }),
  )

  it.effect(
    "refuses a file that links to another file inside, whose real path is inside",
    () =>
      Effect.gen(function* () {
        const { worktree } = makeRoot()
        writeUnder(worktree, "test/m.test.ts", "")
        symlinkSync(`${worktree}/test/m.test.ts`, `${worktree}/test/l.test.ts`)
        expect(yield* inspected(worktree, "test/l.test.ts")).toBe(
          TestRefusalReasons.LinkOnPath,
        )
        expect(yield* inspected(worktree, "test/m.test.ts")).toBe("accepted")
      }),
  )

  it.effect(
    "refuses a FIFO without opening or resolving it, and a directory, and accepts a regular file",
    () =>
      Effect.gen(function* () {
        const { worktree } = makeRoot()
        mkdirSync(`${worktree}/test`)
        makeFifo(`${worktree}/test/f.test.ts`)
        mkdirSync(`${worktree}/test/d.test.ts`)
        writeUnder(worktree, "test/r.test.ts", "")
        const recording = recordingProbe()
        const check = inspectTestFileWith(recording.probe)
        expect(yield* reasonOf(check(worktree, "test/f.test.ts"))).toBe(
          TestRefusalReasons.NotRegularFile,
        )
        expect(recording.calls).toEqual([
          `lstat ${worktree}/test`,
          `lstat ${worktree}/test/f.test.ts`,
        ])
        expect(yield* reasonOf(check(worktree, "test/d.test.ts"))).toBe(
          TestRefusalReasons.NotRegularFile,
        )
        expect(yield* reasonOf(check(worktree, "test/r.test.ts"))).toBe(
          "accepted",
        )
        expect(recording.violations).toEqual([])
        expect(realpathCalls(recording.calls)).toEqual([
          `realpath ${worktree}/test/r.test.ts`,
        ])
      }),
  )

  it.effect(
    "takes the real path only after lstat of every prefix found a regular file at the end",
    () =>
      Effect.gen(function* () {
        const { worktree } = makeRoot()
        writeUnder(worktree, "test/a/b.test.ts", "")
        const recording = recordingProbe()
        expect(
          yield* reasonOf(
            inspectTestFileWith(recording.probe)(worktree, "test/a/b.test.ts"),
          ),
        ).toBe("accepted")
        expect(recording.calls).toEqual([
          `lstat ${worktree}/test`,
          `lstat ${worktree}/test/a`,
          `lstat ${worktree}/test/a/b.test.ts`,
          `realpath ${worktree}/test/a/b.test.ts`,
        ])
      }),
  )

  it.effect(
    "accepts a regular file under the worktree / and joins its paths with one slash (F9)",
    () =>
      Effect.gen(function* () {
        const calls: Array<string> = []
        const entries = {
          "/usr": directory,
          "/usr/bin": directory,
          "/usr/bin/true": regular,
        }
        const probe = modelProbe(
          entries,
          { "/usr/bin/true": "/usr/bin/true" },
          calls,
        )
        expect(
          yield* reasonOf(inspectTestFileWith(probe)("/", "usr/bin/true")),
        ).toBe("accepted")
        expect(calls).toEqual(["/usr", "/usr/bin", "/usr/bin/true"])
      }),
  )

  it.effect(
    "refuses a real path that only shares the worktree's text as a prefix, and the worktree itself",
    () =>
      Effect.gen(function* () {
        const entries = { "/w/a.test.ts": regular }
        const beside = modelProbe(
          entries,
          { "/w/a.test.ts": "/wx/a.test.ts" },
          [],
        )
        expect(
          yield* reasonOf(inspectTestFileWith(beside)("/w", "a.test.ts")),
        ).toBe(TestRefusalReasons.OutsideWorktree)
        const itself = modelProbe(entries, { "/w/a.test.ts": "/w" }, [])
        expect(
          yield* reasonOf(inspectTestFileWith(itself)("/w", "a.test.ts")),
        ).toBe(TestRefusalReasons.OutsideWorktree)
        const inside = modelProbe(
          entries,
          { "/w/a.test.ts": "/w/a.test.ts" },
          [],
        )
        expect(
          yield* reasonOf(inspectTestFileWith(inside)("/w", "a.test.ts")),
        ).toBe("accepted")
      }),
  )

  it.effect("refuses nothing there, and a file used as a directory", () =>
    Effect.gen(function* () {
      const { worktree } = makeRoot()
      writeUnder(worktree, "test/r.test.ts", "")
      expect(yield* inspected(worktree, "test/none.test.ts")).toBe(
        TestRefusalReasons.NotRegularFile,
      )
      expect(yield* inspected(worktree, "test/r.test.ts/x.test.ts")).toBe(
        TestRefusalReasons.NotRegularFile,
      )
    }),
  )

  it.effect(
    "refuses every file of a worktree given by an unresolved path through a linked parent",
    () =>
      Effect.gen(function* () {
        const { root, worktree } = makeRoot()
        writeUnder(worktree, "test/a.test.ts", "")
        symlinkSync(root, `${root}/linked`)
        expect(
          yield* inspected(`${root}/linked/worktree`, "test/a.test.ts"),
        ).toBe(TestRefusalReasons.OutsideWorktree)
        expect(
          yield* inspected(
            realpathSync(`${root}/linked/worktree`),
            "test/a.test.ts",
          ),
        ).toBe("accepted")
      }),
  )
})

describe("openOutputFile (A9, ruling 12)", () => {
  it.effect("refuses a planted link and leaves its target untouched", () =>
    Effect.gen(function* () {
      const { root } = makeRoot()
      writeFileSync(`${root}/target`, "keep")
      symlinkSync(`${root}/target`, `${root}/output`)
      const opened = yield* Effect.exit(openOutputFile(`${root}/output`))
      expect(Exit.isFailure(opened)).toBe(true)
      expect(readFileSync(`${root}/target`, "utf8")).toBe("keep")
    }),
  )

  it.effect(
    "refuses a planted dangling link and creates nothing at its target",
    () =>
      Effect.gen(function* () {
        const { root } = makeRoot()
        symlinkSync(`${root}/created`, `${root}/output`)
        expect(
          Exit.isFailure(yield* Effect.exit(openOutputFile(`${root}/output`))),
        ).toBe(true)
        expect(existsSync(`${root}/created`)).toBe(false)
      }),
  )

  it.effect("refuses a planted FIFO without blocking on it", () =>
    Effect.gen(function* () {
      const { root } = makeRoot()
      makeFifo(`${root}/output`)
      expect(
        Exit.isFailure(yield* Effect.exit(openOutputFile(`${root}/output`))),
      ).toBe(true)
    }),
  )

  it.effect(
    "creates a fresh file and reads its tail back through the descriptor, at most 16 KiB",
    () =>
      Effect.gen(function* () {
        const { root } = makeRoot()
        const descriptor = yield* openOutputFile(`${root}/output`)
        expect(yield* readOutputTail(descriptor)).toBe("")
        const short = new TextEncoder().encode("first\nsecond\n")
        writeSync(descriptor, short, 0, short.byteLength)
        expect(yield* readOutputTail(descriptor)).toBe("first\nsecond\n")
        const long = new TextEncoder().encode(`${"a".repeat(1024 * 1024)}\n`)
        writeSync(descriptor, long, 0, long.byteLength)
        const tail = yield* readOutputTail(descriptor)
        expect(tail.length).toBe(16384)
        expect(tail.endsWith("aaa\n")).toBe(true)
      }),
  )
})
