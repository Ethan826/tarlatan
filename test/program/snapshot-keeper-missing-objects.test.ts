// The snapshot keeper lists a ref whose object is missing as unresolved beside
// a kept ref, and a symbolic link ref to an annotated tag.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, String } from "effect"
import { lstatSync, mkdirSync, writeFileSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { ListedRef, UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import { listKeptRefsWith } from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import {
  cleanRun,
  emptyHome,
  git,
  repositoryMillis,
} from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import {
  sessionId,
  objectIdLength,
  keeperOf,
  complete,
  refsUnder,
  presentAt,
} from "./snapshot-keeper-fixtures.ts"

/**
 * A loose ref of the session whose object is missing, beside a healthy
 * kept ref (review F5B): git 2.50's name listing shows both (dogfood-8a3),
 * a listing that asked for the tree would fail, and `show-ref --verify`
 * fails on it otherwise than "does not resolve", yet the listing goes on,
 * shows it as unresolved beside the kept ref, and removing the session's
 * refs deletes both.
 */
const missingObjectUnresolved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const broken = "refs/tarlatan/s-1/op-8/end"
    const brokenFile = `${setting.identity.commonDir}/${broken}`
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-8`)
    writeFileSync(brokenFile, `${"1".repeat(40)}\n`)
    const verified = yield* cleanRun(setting.identity.path, [
      "show-ref",
      "--verify",
      "--quiet",
      broken,
    ])
    expect([0, 1]).not.toContain(verified.exitCode)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([
      broken,
      open.ref,
    ])
    const withTree = yield* cleanRun(setting.identity.path, [
      "for-each-ref",
      "--format=%(refname) %(objectname) %(tree)",
      "refs/tarlatan/",
    ])
    expect(withTree.exitCode).not.toBe(0)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({
          ref: broken,
          object: Option.some(
            Revision.make(String.repeat(objectIdLength)("1")),
          ),
        }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(brokenFile)).toBe(false)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * A symbolic ref stored as a symbolic link, which `for-each-ref` omits,
 * whose target is an annotated tag of the base (review F5C): the listing
 * shows it with the tag's own object and the tree of the commit the tag
 * peels to; removing the session's refs deletes the link and leaves the
 * tag.
 */
const taggedSymlinkRefListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const tagRef = "refs/tags/kept-tag"
    yield* git(
      setting.identity.path,
      "tag",
      "-a",
      "-m",
      "kept",
      "kept-tag",
      setting.base,
    )
    const tag = Revision.make(
      yield* git(setting.identity.path, "rev-parse", tagRef),
    )
    expect(tag).not.toBe(setting.base)
    yield* git(
      setting.identity.path,
      "config",
      "core.preferSymlinkRefs",
      "true",
    )
    const linked = "refs/tarlatan/s-1/op-6/end"
    yield* git(setting.identity.path, "symbolic-ref", linked, tagRef)
    const link = `${setting.identity.commonDir}/${linked}`
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: linked,
          object: tag,
          tree: Option.some(baseTree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(link)).toBe(false)
    expect(yield* git(setting.identity.path, "rev-parse", tagRef)).toBe(tag)
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "lists a ref whose object is missing as unresolved beside a kept " +
      "ref, and removes both (review F5B)",
    inSupervisor(missingObjectUnresolved),
    repositoryMillis,
  )
  it.effect(
    "lists a symbolic link ref to an annotated tag with the tag's object " +
      "and its commit's tree, and removes it alone (review F5C)",
    inSupervisor(taggedSymlinkRefListed),
    repositoryMillis,
  )
})
