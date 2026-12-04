// The snapshot keeper and ref aliases: removing an alias of the open ref in
// files and reftable repositories, names with U+2028 or U+2029, and symbolic
// refs stored as symbolic links, resolved by their exact name.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { lstatSync } from "node:fs"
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
  keeperOf,
  complete,
  refsUnder,
  supervisorBranch,
  nowhere,
  isSymbolic,
  presentAt,
  branchRoot,
  inReftable,
} from "./snapshot-keeper-fixtures.ts"

/**
 * An alias of the session's `open` that sorts after it, `z-alias`: `open`
 * is deleted first, the alias is then dangling, and it must still be
 * deleted, since git refuses an old value for a dangling symbolic ref
 * (review 3 F3 re-review). Run on both backends.
 */
const aliasRemovedAfterItsTarget = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const tree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const open = yield* keeper.keep(tree, {
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const alias = "refs/tarlatan/s-1/z-alias"
    yield* git(setting.identity.path, "symbolic-ref", alias, open.ref)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      (yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity)).entries,
    ).toEqual([
      new ListedRef({ ref: open.ref, object: commit, tree: Option.some(tree) }),
      new ListedRef({ ref: alias, object: commit, tree: Option.some(tree) }),
    ])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* isSymbolic(setting, alias)).toBe(false)
    expect(
      (yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity)).entries,
    ).toEqual([])
  })

/**
 * Ref names git accepts that hold U+2028 and U+2029 (review 3 F4
 * re-review): a dangling symbolic ref named with one is listed as
 * unresolved, a resolved ref named with the other is listed by git without
 * failing the listing, and removing the session's refs deletes both.
 */
const unicodeNamesListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/line sep"
    const resolved = "refs/tarlatan/s-1/para sep"
    expect(
      (yield* cleanRun(emptyHome, ["check-ref-format", dangling])).exitCode,
    ).toBe(0)
    expect(
      (yield* cleanRun(emptyHome, ["check-ref-format", resolved])).exitCode,
    ).toBe(0)
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    yield* git(setting.identity.path, "update-ref", resolved, setting.base)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
        new ListedRef({
          ref: resolved,
          object: setting.base,
          tree: Option.some(baseTree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * A symbolic ref to the supervisor branch stored as a symbolic link under
 * `core.preferSymlinkRefs` (review F3B): its target is relative to the git
 * directory, so `for-each-ref` omits it, yet git resolves it by name; the
 * listing shows it with the branch's commit and tree, and removing the
 * session's refs deletes the link and leaves the branch.
 */
const symlinkRefResolvedByName = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* git(
      setting.identity.path,
      "config",
      "core.preferSymlinkRefs",
      "true",
    )
    const linked = "refs/tarlatan/s-1/op-6/end"
    yield* git(setting.identity.path, "symbolic-ref", linked, supervisorBranch)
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
          object: setting.base,
          tree: Option.some(baseTree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(link)).toBe(false)
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
  })

/**
 * A dangling symbolic ref of the session beside a branch whose name is
 * the symbolic ref's whole path (review F4B): `rev-parse` falls through
 * from the dangling ref to the branch, but the listing resolves only the
 * exact ref, so the symbolic ref is unresolved, with no tree; removing the
 * session's refs deletes it and leaves the branch.
 */
const exactRefNotExpanded = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const dangling = "refs/tarlatan/s-1/op-4/end"
    const shadow = `${branchRoot}${dangling}`
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    yield* git(setting.identity.path, "update-ref", shadow, setting.base)
    expect(
      yield* git(
        setting.identity.path,
        "rev-parse",
        "--verify",
        "--quiet",
        dangling,
      ),
    ).toBe(setting.base)
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([new UnresolvedRef({ ref: dangling })]))
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* git(setting.identity.path, "rev-parse", shadow)).toBe(
      setting.base,
    )
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "removes an alias of the open ref that sorts after it, dangling by " +
      "its turn (review 3 F3 re-review)",
    inSupervisor(aliasRemovedAfterItsTarget),
    repositoryMillis,
  )
  it.effect(
    "in a reftable repository, removes an alias of the open ref that " +
      "sorts after it (review 3 F3 re-review)",
    inReftable(aliasRemovedAfterItsTarget),
    repositoryMillis,
  )
  it.effect(
    "lists and removes refs whose names hold U+2028 or U+2029 (review 3 " +
      "F4 re-review)",
    inSupervisor(unicodeNamesListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "lists a symbolic ref stored as a symbolic link that for-each-ref " +
      "omits with its commit's tree, and removes it alone (review F3B)",
    inSupervisor(symlinkRefResolvedByName),
    repositoryMillis,
  )
  it.effect(
    "resolves only the exact ref, so a dangling symbolic ref beside a " +
      "branch named with its whole path is unresolved (review F4B)",
    inSupervisor(exactRefNotExpanded),
    repositoryMillis,
  )
})
