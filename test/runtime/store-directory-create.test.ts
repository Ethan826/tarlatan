// Creating a store directory: mode 0700 under any umask, an existing directory
// used as it is, and a missing parent or a file at the path refused by name.
// A symbolic link to a directory is followed, one to a file is refused, and a
// dangling one is left to `LayoutRefused`.
// Split from store-directory.test.ts; its full header is in
// store-directory.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { preparedStoreDirectory } from "../../src/program/store-directory.ts"
import { createStoreDirectory } from "../../src/runtime/store-directory.ts"
import { described, inTemporary } from "./store-directory-fixtures.ts"

/** The permission bits of st_mode. */
const permissionBits = 0o777

/** The mode tarlatan creates a store directory with. */
const privateMode = 0o700

/** A mode an existing directory keeps: group and others may read and search. */
const openMode = 0o755

/** A umask that removes every bit, the owner's included. */
const restrictiveUmask = 0o777

/** A umask that removes nothing. */
const permissiveUmask = 0o000

/** The permission bits of the entry at `path`, without following a link. */
const modeOf = (path: string) => lstatSync(path).mode & permissionBits

/** Runs `effect` with the process umask set to `mask`, restoring the previous
 * umask afterwards. */
const underUmask = <A, E>(mask: number, effect: Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => process.umask(mask)),
    () => effect,
    (previous) =>
      Effect.sync(() => {
        process.umask(previous)
      }),
  )

/** Creates `<dir>/state` under the umask `mask` and expects mode 0700. */
const createdPrivate = (mask: number) => (dir: string) =>
  Effect.gen(function* () {
    const path = `${dir}/state`
    yield* underUmask(mask, createStoreDirectory(path))
    expect(modeOf(path)).toBe(privateMode)
    expect(readdirSync(path)).toEqual([])
    expect(
      yield* underUmask(mask, preparedStoreDirectory(`${dir}/ledger`)),
    ).toBe(`${dir}/ledger`)
    expect(modeOf(`${dir}/ledger`)).toBe(privateMode)
  })

const existingKept = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    chmodSync(`${dir}/state`, openMode)
    writeFileSync(`${dir}/state/log.sqlite`, "kept")
    expect(yield* preparedStoreDirectory(`${dir}/state`)).toBe(`${dir}/state`)
    expect(modeOf(`${dir}/state`)).toBe(openMode)
    expect(readdirSync(`${dir}/state`)).toEqual(["log.sqlite"])
  })

const missingParentRefused = (dir: string) =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      preparedStoreDirectory(`${dir}/missing/state`),
    )
    expect(described(failure)).toEqual([
      "StoreDirectoryParentMissing",
      `${dir}/missing/state`,
      `${dir}/missing`,
    ])
    expect(readdirSync(dir)).toEqual([])
  })

const fileRefused = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/state`, "a file")
    const failure = yield* Effect.flip(preparedStoreDirectory(`${dir}/state`))
    expect(described(failure)).toEqual([
      "StoreDirectoryRefused",
      `${dir}/state`,
      "is not a directory",
    ])
    expect(lstatSync(`${dir}/state`).isFile()).toBe(true)
  })

const linkToDirectoryFollowed = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/real`)
    chmodSync(`${dir}/real`, openMode)
    symlinkSync(`${dir}/real`, `${dir}/state`)
    expect(yield* preparedStoreDirectory(`${dir}/state`)).toBe(`${dir}/state`)
    expect(lstatSync(`${dir}/state`).isSymbolicLink()).toBe(true)
    expect(modeOf(`${dir}/real`)).toBe(openMode)
    expect(readdirSync(`${dir}/real`)).toEqual([])
  })

const linkToFileRefused = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/file`, "a file")
    symlinkSync(`${dir}/file`, `${dir}/state`)
    const failure = yield* Effect.flip(preparedStoreDirectory(`${dir}/state`))
    expect(described(failure)).toEqual([
      "StoreDirectoryRefused",
      `${dir}/file`,
      "is not a directory",
    ])
    expect(lstatSync(`${dir}/state`).isSymbolicLink()).toBe(true)
  })

const danglingLinkUnresolved = (dir: string) =>
  Effect.gen(function* () {
    symlinkSync(`${dir}/not-yet`, `${dir}/state`)
    const [tag, reason] = described(
      yield* Effect.flip(preparedStoreDirectory(`${dir}/state`)),
    )
    expect(tag).toBe("LayoutRefused")
    expect(reason).toContain(`cannot resolve ${dir}/state`)
    expect(existsSync(`${dir}/not-yet`)).toBe(false)
    expect(lstatSync(`${dir}/state`).isSymbolicLink()).toBe(true)
  })

describe("creating a store directory", () => {
  it.effect("makes mode 0700 under a restrictive umask", () =>
    inTemporary(createdPrivate(restrictiveUmask)),
  )
  it.effect("makes mode 0700 under a permissive umask", () =>
    inTemporary(createdPrivate(permissiveUmask)),
  )
  it.effect("uses an existing directory as it is, its mode unchanged", () =>
    inTemporary(existingKept),
  )
  it.effect(
    "refuses a missing parent, naming the directory and its parent, and " +
      "creates nothing",
    () => inTemporary(missingParentRefused),
  )
  it.effect("refuses a file at the path, naming it, and leaves the file", () =>
    inTemporary(fileRefused),
  )
  it.effect(
    "follows a symbolic link to a directory and uses that directory as it is",
    () => inTemporary(linkToDirectoryFollowed),
  )
  it.effect("refuses a symbolic link to a file, naming the resolved path", () =>
    inTemporary(linkToFileRefused),
  )
  it.effect(
    "leaves a dangling symbolic link to LayoutRefused and creates nothing " +
      "through it",
    () => inTemporary(danglingLinkUnresolved),
  )
})
