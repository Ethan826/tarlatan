// A store directory on disk (dogfood-1 finding): Runtime reads what is at
// the path without following a link and creates one directory with mode
// 0700 whatever the umask; Program (preparedStoreDirectory) resolves the
// path, creates a missing directory whose parent exists, uses an existing
// directory as it is, follows a symbolic link to a directory (owner
// ruling, dogfood-2), and refuses a missing parent or a file. A refusal
// names the path and creates nothing. A dangling link cannot be resolved
// and stays `LayoutRefused`. Run on real temporary directories.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import {
  StoreDirectoryAbsent,
  StoreDirectoryFound,
} from "../../src/domain/store-directory.ts"
import { checkedStoreDirectory } from "../../src/program/store-directory.ts"
import { readStoreDirectory } from "../../src/runtime/store-directory.ts"
import { described, inTemporary } from "./store-directory-fixtures.ts"

const readsAbsent = (dir: string) =>
  Effect.gen(function* () {
    expect(yield* readStoreDirectory(`${dir}/state`)).toEqual(
      new StoreDirectoryAbsent({ parentPresent: true }),
    )
    expect(yield* readStoreDirectory(`${dir}/missing/state`)).toEqual(
      new StoreDirectoryAbsent({ parentPresent: false }),
    )
  })

const readsEntries = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/real`)
    writeFileSync(`${dir}/file`, "")
    symlinkSync(`${dir}/real`, `${dir}/link`)
    expect(yield* readStoreDirectory(`${dir}/real`)).toEqual(
      new StoreDirectoryFound({ link: false, directory: true }),
    )
    expect(yield* readStoreDirectory(`${dir}/file`)).toEqual(
      new StoreDirectoryFound({ link: false, directory: false }),
    )
    expect(yield* readStoreDirectory(`${dir}/link`)).toEqual(
      new StoreDirectoryFound({ link: true, directory: false }),
    )
  })

const checkedCreatesNothing = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/real`)
    symlinkSync(`${dir}/not-yet`, `${dir}/dangling`)
    yield* checkedStoreDirectory(`${dir}/state`)
    yield* checkedStoreDirectory(`${dir}/missing/state`)
    yield* checkedStoreDirectory(`${dir}/real`)
    yield* checkedStoreDirectory(`${dir}/dangling`)
    expect([
      existsSync(`${dir}/state`),
      existsSync(`${dir}/missing`),
      existsSync(`${dir}/not-yet`),
    ]).toEqual([false, false, false])
  })

const checkedRefusesFile = (dir: string) =>
  Effect.gen(function* () {
    writeFileSync(`${dir}/state`, "a file")
    const failure = yield* Effect.flip(checkedStoreDirectory(`${dir}/state`))
    expect(described(failure)).toEqual([
      "StoreDirectoryRefused",
      `${dir}/state`,
      "is not a directory",
    ])
    expect(lstatSync(`${dir}/state`).isFile()).toBe(true)
  })

describe("readStoreDirectory", () => {
  it.effect("reads nothing at the path, and whether the parent is there", () =>
    inTemporary(readsAbsent),
  )
  it.effect(
    "reads a directory, a file and a symbolic link without following it",
    () => inTemporary(readsEntries),
  )
})

describe("checking a store directory before the binding is read", () => {
  it.effect(
    "creates nothing and passes a missing, a present and an unresolvable path",
    () => inTemporary(checkedCreatesNothing),
  )
  it.effect("refuses a file at the path, naming it", () =>
    inTemporary(checkedRefusesFile),
  )
})
