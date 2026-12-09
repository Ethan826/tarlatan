// Dogfood-33 ruling 2 (F5): once `mkdtemp` has made a launch's temporary
// directory, a failed `chmod` or `lstat` removes it before failing with
// `TestLaunchFilesFailed` naming the made path and the cause; when that
// removal fails too, the error names the made path and both causes and a
// removal was attempted. A failed `mkdtemp` makes nothing and names the
// prefix. Each failure is a real file call on a missing path, so its
// cause is the system's. The rollback removes an empty directory only
// (review F7): content found there is kept and the error names both
// causes. Counterexamples: the partly made directory left behind; the
// prefix named in place of the made path; one cause dropped; a recursive
// rollback deleting content.
// New behavior; at the base (fe5c0d1) `makeTemporaryDirectoryWith` does
// not exist.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  type DirectoryCalls,
  diskDirectoryCalls,
  makeTemporaryDirectoryWith,
} from "../../src/runtime/temporary-directory.ts"

/** A name nothing is made at, so a call on it fails with ENOENT. */
const missing = "missing-entry"

/** The separator the reason puts between the two causes. */
const bothSeparator = "; removing it failed too: "

/** chmod(2) of an entry that is not there. */
const failingChmod = (path: string, mode: number) => {
  chmodSync(`${path}/${missing}`, mode)
}

/** lstat(2) of an entry that is not there. */
const failingLstat = (path: string) =>
  lstatSync(`${path}/${missing}`, { bigint: true })

/** A removal of an entry that is not there, leaving `path` in place. */
const failingRemoval = (path: string) => {
  rmSync(`${path}/${missing}`, { recursive: false, force: false })
}

/** mkdtemp(3) under a parent that is not there. */
const failingMkdtemp = (prefix: string) => mkdtempSync(`${prefix}/${missing}/x`)

/** The disk's calls with `overrides`, recording each removal attempted. */
const callsWith = (
  overrides: Partial<DirectoryCalls>,
  removal: (path: string) => void = diskDirectoryCalls.rmdir,
) => {
  const removals: Array<string> = []
  const calls: DirectoryCalls = {
    ...diskDirectoryCalls,
    ...overrides,
    rmdir: (path) => {
      removals.push(path)
      removal(path)
    },
  }
  return { calls, removals }
}

/** Runs `use` over a fresh, empty root, removed afterwards. */
const inRoot = <A, E>(use: (root: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => realpathSync(mkdtempSync(`${tmpdir()}/tl-tmpdir-`))),
    use,
    (root) =>
      Effect.sync(() => {
        rmSync(root, { recursive: true, force: true })
      }),
  )

/** One step after `mkdtemp`, made to fail. */
interface FailingStep {
  readonly step: string
  readonly overrides: Partial<DirectoryCalls>
}

/** The two steps after `mkdtemp`, each made to fail. */
const failingSteps: ReadonlyArray<FailingStep> = [
  { step: "chmod", overrides: { chmod: failingChmod } },
  { step: "lstat", overrides: { lstat: failingLstat } },
]

const madePrivately = (root: string) =>
  Effect.gen(function* () {
    const { calls, removals } = callsWith({})
    const made = yield* makeTemporaryDirectoryWith(calls)(root, "s.op.")
    expect(made.path.startsWith(`${root}/s.op.`)).toBe(true)
    expect(lstatSync(made.path).mode & 0o777).toBe(0o700)
    expect(removals).toEqual([])
  })

const mkdtempFails = (root: string) =>
  Effect.gen(function* () {
    const { calls, removals } = callsWith({ mkdtemp: failingMkdtemp })
    const failed = yield* Effect.flip(
      makeTemporaryDirectoryWith(calls)(root, "s.op."),
    )
    expect(failed.path).toBe(`${root}/s.op.`)
    expect(failed.reason).toContain("ENOENT")
    expect(removals).toEqual([])
    expect(readdirSync(root)).toEqual([])
  })

const stepFails = (failing: FailingStep) => (root: string) =>
  Effect.gen(function* () {
    const { calls, removals } = callsWith(failing.overrides)
    const failed = yield* Effect.flip(
      makeTemporaryDirectoryWith(calls)(root, "s.op."),
    )
    expect(removals).toHaveLength(1)
    const made = Option.getOrElse(Arr.head(removals), () => "")
    expect(made.startsWith(`${root}/s.op.`)).toBe(true)
    expect(made).not.toBe(`${root}/s.op.`)
    expect(failed.path).toBe(made)
    expect(failed.reason).toContain("ENOENT")
    expect(failed.reason).toContain(failing.step)
    expect(failed.reason).not.toContain(bothSeparator)
    expect(existsSync(made)).toBe(false)
    expect(readdirSync(root)).toEqual([])
  })

const stepAndRemovalFail = (failing: FailingStep) => (root: string) =>
  Effect.gen(function* () {
    const { calls, removals } = callsWith(failing.overrides, failingRemoval)
    const failed = yield* Effect.flip(
      makeTemporaryDirectoryWith(calls)(root, "s.op."),
    )
    expect(removals).toHaveLength(1)
    const made = Option.getOrElse(Arr.head(removals), () => "")
    expect(made.startsWith(`${root}/s.op.`)).toBe(true)
    expect(failed.path).toBe(made)
    const causes = Str.split(failed.reason, bothSeparator)
    expect(causes).toHaveLength(2)
    const stepCause = Option.getOrElse(Arr.get(causes, 0), () => "")
    const removalCause = Option.getOrElse(Arr.get(causes, 1), () => "")
    expect(stepCause).toContain(failing.step)
    expect(removalCause).toContain("ENOENT")
    expect(removalCause).toContain(missing)
  })

/**
 * A chmod(2) that finds a file written into the made directory first, then
 * fails: the rollback finds the directory no longer empty.
 */
const chmodAfterContent = (path: string, mode: number) => {
  writeFileSync(`${path}/kept`, "content")
  failingChmod(path, mode)
}

const contentKept = (root: string) =>
  Effect.gen(function* () {
    const { calls, removals } = callsWith({ chmod: chmodAfterContent })
    const failed = yield* Effect.flip(
      makeTemporaryDirectoryWith(calls)(root, "s.op."),
    )
    expect(removals).toHaveLength(1)
    const made = Option.getOrElse(Arr.head(removals), () => "")
    expect(failed.path).toBe(made)
    const causes = Str.split(failed.reason, bothSeparator)
    expect(causes).toHaveLength(2)
    expect(Option.getOrElse(Arr.get(causes, 0), () => "")).toContain("chmod")
    expect(Option.getOrElse(Arr.get(causes, 1), () => "")).toContain(
      "ENOTEMPTY",
    )
    expect(readFileSync(`${made}/kept`, "utf8")).toBe("content")
  })

describe("makeTemporaryDirectoryWith (ruling 2, F5)", () => {
  it.effect(
    "the rollback removes an empty directory only, keeping content (F7)",
    () => inRoot(contentKept),
  )
  it.effect("makes a 0700 directory under the root with the prefix", () =>
    inRoot(madePrivately),
  )
  it.effect("a failed mkdtemp names the prefix and makes nothing", () =>
    inRoot(mkdtempFails),
  )
  it.effect.each(failingSteps)(
    "a failed $step removes the made directory, naming it and the cause",
    (failing) => inRoot(stepFails(failing)),
  )
  it.effect.each(failingSteps)(
    "a failed $step whose removal fails too names the path and both causes",
    (failing) => inRoot(stepAndRemovalFail(failing)),
  )
})
