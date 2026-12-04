// `inspectTestFile` and `openOutputFile` and links: a real path that only
// shares the worktree's text, a missing file and a linked parent are refused,
// and `openOutputFile` refuses a planted link, dangling link or FIFO and reads
// back a bounded tail of a fresh file.
// Split from test-paths.test.ts; its full header is in test-paths.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import {
  existsSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs"
import { TextEncoder } from "node:util"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import {
  openOutputFile,
  readOutputTail,
} from "../../src/runtime/test-output.ts"
import { inspectTestFileWith } from "../../src/runtime/test-paths.ts"
import { writeUnder } from "../facade/tl-test-fixture.ts"
import {
  makeRoot,
  makeFifo,
  reasonOf,
  inspected,
  modelProbe,
  regular,
} from "./test-paths-fixtures.ts"

describe("inspectTestFile (C1)", () => {
  it.effect(
    "refuses a real path that only shares the worktree's text as a prefix, " +
      "and the worktree itself",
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
    "refuses every file of a worktree given by an unresolved path through a " +
      "linked parent",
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
    "creates a fresh file and reads its tail back through the descriptor, at " +
      "most 16 KiB",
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
