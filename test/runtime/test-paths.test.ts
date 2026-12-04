// The files of a `tl-test` run on disk (C1, A9; dogfood-10 rulings 4 and
// 12): links anywhere on a file's path are refused, inside or outside the
// worktree, a FIFO and a directory are not regular files and the FIFO is
// never opened (opening it would hang this test), and the output file's
// opener refuses a planted link or FIFO without touching what is there.
// Each refusal has the same tree with real entries beside it, accepted.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdirSync, symlinkSync } from "node:fs"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import { inspectTestFileWith } from "../../src/runtime/test-paths.ts"
import { writeUnder } from "../facade/tl-test-fixture.ts"
import { recordingProbe } from "./test-path-probes.ts"
import {
  makeRoot,
  makeFifo,
  reasonOf,
  inspected,
  modelProbe,
  directory,
  regular,
} from "./test-paths-fixtures.ts"

/** The realpath calls among a recording probe's calls. */
const realpathCalls = (calls: ReadonlyArray<string>) =>
  calls.filter((call) => call.startsWith("realpath "))

describe("inspectTestFile (C1)", () => {
  it.effect(
    "refuses a path through a link to a directory outside, and accepts the " +
      "real directory",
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
    "refuses a file that links to another file inside, whose real path is " +
      "inside",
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
    "refuses a FIFO without opening or resolving it, and a directory, and " +
      "accepts a regular file",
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
    "takes the real path only after lstat of every prefix found a regular " +
      "file at the end",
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
    "accepts a regular file under the worktree / and joins its paths with " +
      "one slash (F9)",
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
})
