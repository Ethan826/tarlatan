// The snapshot keeper and symbolic refs: it removes the session's own, never
// the branch it names, fails to keep on one, and lists a dangling one.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { lstatSync, mkdirSync, symlinkSync } from "node:fs"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen, KeptAtStart } from "../../src/domain/kept-points.ts"
import { KeptRefFailed } from "../../src/domain/kept-ref-errors.ts"
import { ListedRef, UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import { listKeptRefsWith } from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { emptyHome, git, repositoryMillis } from "../runtime/git-repo.ts"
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
} from "./snapshot-keeper-fixtures.ts"

const symbolicRefDeletedAlone = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const symbolic = "refs/tarlatan/s-1/op-1/end"
    yield* git(
      setting.identity.path,
      "symbolic-ref",
      symbolic,
      supervisorBranch,
    )
    expect(yield* refsUnder(setting, "refs/tarlatan/s-1/")).toEqual([
      symbolic,
      "refs/tarlatan/s-1/open",
    ])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* refsUnder(setting, supervisorBranch)).toEqual([
      supervisorBranch,
    ])
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
    expect(yield* git(setting.identity.path, "rev-parse", "HEAD")).toBe(
      setting.base,
    )
  })

const symbolicRefNotFollowedOnCreate = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const dangling = "refs/tarlatan/s-1/op-2/start"
    const elsewhere = "refs/heads/elsewhere"
    yield* git(setting.identity.path, "symbolic-ref", dangling, elsewhere)
    const request = {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-2") }),
      base: setting.base,
    }
    expect(yield* Effect.flip(keeper.takeAndKeep(request))).toBeInstanceOf(
      KeptRefFailed,
    )
    expect(yield* refsUnder(setting, elsewhere)).toEqual([])
    expect(yield* git(setting.identity.path, "symbolic-ref", dangling)).toBe(
      elsewhere,
    )
    const toBranch = "refs/tarlatan/s-1/op-3/start"
    yield* git(
      setting.identity.path,
      "symbolic-ref",
      toBranch,
      supervisorBranch,
    )
    const onBranch = {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-3") }),
      base: setting.base,
    }
    expect(yield* Effect.flip(keeper.takeAndKeep(onBranch))).toBeInstanceOf(
      KeptRefFailed,
    )
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
    expect(yield* git(setting.identity.path, "symbolic-ref", toBranch)).toBe(
      supervisorBranch,
    )
  })

const danglingListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    const otherDangling = "refs/tarlatan/s-2/open"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    yield* git(setting.identity.path, "symbolic-ref", otherDangling, nowhere)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([
      "refs/tarlatan/s-1/open",
    ])
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(open.tree),
        }),
        new UnresolvedRef({ ref: otherDangling }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* isSymbolic(setting, otherDangling)).toBe(true)
    expect(yield* refsUnder(setting, nowhere)).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([new UnresolvedRef({ ref: otherDangling })]))
    expect(yield* git(setting.identity.path, "rev-parse", "HEAD")).toBe(
      setting.base,
    )
  })

/**
 * A dangling symbolic ref stored as a symbolic link, the files backend's
 * form under `core.preferSymlinkRefs`: git reads it as a symbolic ref,
 * `for-each-ref` skips it, and the listing still finds it as unresolved;
 * removing the session's refs deletes the link and creates nothing it
 * names (review 3 F3 re-review).
 */
const symlinkRefListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const linked = "refs/tarlatan/s-1/op-5/end"
    const link = `${setting.identity.commonDir}/${linked}`
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-5`)
    symlinkSync(nowhere, link)
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(
      yield* git(setting.identity.path, "symbolic-ref", "--quiet", linked),
    ).toBe(nowhere)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([open.ref])
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: linked }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(link)).toBe(false)
    expect(yield* refsUnder(setting, nowhere)).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "removes a symbolic ref of the session itself, never the branch it names",
    inSupervisor(symbolicRefDeletedAlone),
    repositoryMillis,
  )
  it.effect(
    "fails to keep on a symbolic ref, dangling or to the branch, " +
      "creating and moving nothing it names",
    inSupervisor(symbolicRefNotFollowedOnCreate),
    repositoryMillis,
  )
  it.effect(
    "lists a dangling symbolic ref git's listing skips, and removes the " +
      "session's (review 2 F2)",
    inSupervisor(danglingListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "lists a dangling symbolic ref stored as a symbolic link as " +
      "unresolved, and removes it (review 3 F3 re-review)",
    inSupervisor(symlinkRefListedAndRemoved),
    repositoryMillis,
  )
})
