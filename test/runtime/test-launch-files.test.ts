// Preflight's file checks on the disk (design "Preflight"; dogfood-11
// ruling 7; review finding F4): a FIFO with its execute bits set, named
// directly or through a link, is not an executable regular file, and has
// no real path here, and neither check opens it. Opening it would block
// until a writer came, so a check that opened it would hang this test
// until its time limit. A regular executable file, direct or linked, is
// accepted beside them.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { isExecutableFile } from "../../src/runtime/test-launch-files.ts"
import { diskResolution } from "../../src/runtime/launch-path-disk.ts"
import {
  type PathResolution,
  realPathIfAny,
  resolvedPathWith,
} from "../../src/runtime/launch-path-resolution.ts"

/** The bound on each test here, in milliseconds: a check that opened the FIFO
 * would block past it. */
const testMillis = 10_000

/** A fresh directory, by its real path, holding an executable FIFO, a link to
 * it, an executable file and a link to that. */
const plantedEntries = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-launch-files-`))
  expect(
    spawnSync("/usr/bin/mkfifo", [`${root}/fifo`], { encoding: "utf8" }).status,
  ).toBe(0)
  chmodSync(`${root}/fifo`, 0o755)
  symlinkSync(`${root}/fifo`, `${root}/fifo-link`)
  writeFileSync(`${root}/program`, "#!/bin/sh\nexit 0\n")
  chmodSync(`${root}/program`, 0o755)
  symlinkSync(`${root}/program`, `${root}/program-link`)
  return root
}

describe(
  "isExecutableFile and realPathIfAny on a FIFO (review finding " + "F4)",
  () => {
    it.effect(
      "refuse an executable FIFO, direct and through a link, without opening " +
        "it, and accept a regular executable file",
      () =>
        Effect.gen(function* () {
          const root = plantedEntries()
          expect(yield* isExecutableFile(`${root}/fifo`)).toBe(false)
          expect(yield* isExecutableFile(`${root}/fifo-link`)).toBe(false)
          expect(yield* realPathIfAny(`${root}/fifo`)).toEqual(Option.none())
          expect(yield* realPathIfAny(`${root}/fifo-link`)).toEqual(
            Option.none(),
          )
          expect(yield* isExecutableFile(`${root}/program`)).toBe(true)
          expect(yield* isExecutableFile(`${root}/program-link`)).toBe(true)
          expect(yield* realPathIfAny(`${root}/program-link`)).toEqual(
            Option.some(`${root}/program`),
          )
          expect(yield* realPathIfAny(root)).toEqual(Option.some(root))
          rmSync(root, { recursive: true, force: true })
        }),
      testMillis,
    )
  },
)

/** Makes a FIFO at `path`. */
const fifoAt = (path: string) => {
  expect(
    spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" }).status,
  ).toBe(0)
}

/**
 * The disk's resolution, except that the first lstat of `target` is
 * answered from the disk and then `swap` replaces the entry, so every
 * later call meets what the swap left (correction 2, finding F2).
 */
const swappingAfterFirstLook = (
  target: string,
  swap: () => void,
): PathResolution => {
  const swapped = { done: false }
  return {
    ...diskResolution,
    kindOf: (path) => {
      const kind = diskResolution.kindOf(path)
      if (path === target && !swapped.done) {
        swapped.done = true
        swap()
      }
      return kind
    },
  }
}

describe(
  "realPathOfFileOrDirectory when the entry changes after it is " +
    "looked at (correction 2, finding F2)",
  () => {
    /** A fresh directory, by its real path, with a directory `cache/entry` in
     * it
     * and a regular file `cache/file`. */
    const plantedCache = () => {
      const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-resolve-`))
      mkdirSync(`${root}/cache`)
      mkdirSync(`${root}/cache/entry`)
      writeFileSync(`${root}/cache/file`, "x")
      return root
    }

    /** Replaces the entry at `path` with a FIFO. */
    const byFifo = fifoAt

    /** Replaces the entry at `path` with a link to a new FIFO beside it. */
    const byLinkToFifo = (path: string) => {
      fifoAt(`${path}-fifo`)
      symlinkSync(`${path}-fifo`, path)
    }

    it.each([
      ["a directory, replaced by a FIFO", "entry", byFifo],
      ["a directory, replaced by a link to a FIFO", "entry", byLinkToFifo],
      ["a regular file, replaced by a FIFO", "file", byFifo],
      ["a regular file, replaced by a link to a FIFO", "file", byLinkToFifo],
    ])(
      "returns the path as looked at, without opening the replacement, for " +
        "%s " +
        "after the look",
      (_name, entry, replace) => {
        const root = plantedCache()
        const target = `${root}/cache/${entry}`
        const swap = () => {
          rmSync(target, { recursive: true, force: true })
          replace(target)
        }
        expect(
          resolvedPathWith(swappingAfterFirstLook(target, swap))(target),
        ).toEqual(Option.some(target))
        rmSync(root, { recursive: true, force: true })
      },
      testMillis,
    )

    it.each([
      ["a FIFO", byFifo],
      ["a link to a FIFO", byLinkToFifo],
    ])(
      "gives none, without blocking, when a directory still to be walked " +
        "through is replaced by %s after its look",
      (_name, replace) => {
        const root = plantedCache()
        const swap = () => {
          rmSync(`${root}/cache`, { recursive: true, force: true })
          replace(`${root}/cache`)
        }
        expect(
          resolvedPathWith(swappingAfterFirstLook(`${root}/cache`, swap))(
            `${root}/cache/entry`,
          ),
        ).toEqual(Option.none())
        rmSync(root, { recursive: true, force: true })
      },
      testMillis,
    )

    it(
      "matches realpath on the test's own temporary directory, which lies " +
        "behind macOS's /var link",
      () => {
        expect(resolvedPathWith(diskResolution)(tmpdir())).toEqual(
          Option.some(realpathSync(tmpdir())),
        )
      },
    )

    it("resolves the same entries when nothing changes", () => {
      const root = plantedCache()
      symlinkSync(`${root}/cache/entry`, `${root}/cache/entry-link`)
      symlinkSync("file", `${root}/cache/file-link`)
      const resolve = resolvedPathWith(diskResolution)
      expect(resolve(`${root}/cache/entry`)).toEqual(
        Option.some(`${root}/cache/entry`),
      )
      expect(resolve(`${root}/cache/entry-link`)).toEqual(
        Option.some(`${root}/cache/entry`),
      )
      expect(resolve(`${root}/cache/file`)).toEqual(
        Option.some(`${root}/cache/file`),
      )
      expect(resolve(`${root}/cache/file-link`)).toEqual(
        Option.some(`${root}/cache/file`),
      )
      expect(resolve(`${root}/cache/entry/..`)).toEqual(
        Option.some(`${root}/cache`),
      )
      expect(resolve("/")).toEqual(Option.some("/"))
      rmSync(root, { recursive: true, force: true })
    })

    it("gives none for a link loop", () => {
      const root = plantedCache()
      symlinkSync(`${root}/cache/b`, `${root}/cache/a`)
      symlinkSync(`${root}/cache/a`, `${root}/cache/b`)
      expect(resolvedPathWith(diskResolution)(`${root}/cache/a`)).toEqual(
        Option.none(),
      )
      rmSync(root, { recursive: true, force: true })
    })
  },
)
