// The snapshot keeper deletes a ref whose object is missing with its listed id
// as the old value, and a symbolic alias of one.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Ref, String } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { snapshotKeeperWith } from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { type StartGit } from "../../src/runtime/git-runners.ts"
import { emptyHome, git, repositoryMillis } from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import {
  sessionId,
  objectIdLength,
  refsUnder,
  nowhere,
  isSymbolic,
  presentAt,
} from "./snapshot-keeper-fixtures.ts"

/**
 * The number of trailing args of `update-ref --no-deref -d <ref> <oid>`, the
 * fixed identity before them left out.
 */
const deletionArgCount = 5

/**
 * The process call that records every git command's args in `calls`, then runs
 * it for real.
 */
const recordingInto =
  (calls: Ref.Ref<ReadonlyArray<ReadonlyArray<string>>>): StartGit =>
  (invocation) =>
    Effect.andThen(
      Ref.update(calls, Arr.append(invocation.args)),
      startGit(invocation),
    )

/**
 * A ref git lists whose object is missing is deleted by its exact name
 * with the object id git listed as the old value (dogfood-8a4 F1), never
 * by name alone; the dangling symbolic ref beside it, which has no id, is
 * still deleted with none.
 */
const missingObjectDeletedWithItsId = (setting: Setting) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([])
    const keeper = snapshotKeeperWith(
      recordingInto(calls),
      noAttributeAllowance,
    )(
      emptyHome,
      setting.state,
    )(setting.identity)
    yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const broken = "refs/tarlatan/s-1/op-8/end"
    const missing = Revision.make(String.repeat(objectIdLength)("1"))
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-8`)
    writeFileSync(`${setting.identity.commonDir}/${broken}`, `${missing}\n`)
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    const deletions = Arr.filter(yield* Ref.get(calls), (args) =>
      Arr.contains(args, "-d"),
    )
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, broken)),
        Arr.takeRight(deletionArgCount),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", broken, missing]])
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, dangling)),
        Arr.takeRight(deletionArgCount - 1),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", dangling]])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
  })

/**
 * A symbolic alias of a direct ref whose object is missing, sorting after
 * it, is deleted with no old value (dogfood-8a4 re-review F1): git may list it
 * with the target's id, but once the target is deleted the alias is dangling
 * and git refuses any old value for it. The target is still deleted with
 * its listed id, and nothing remains.
 */
const aliasOfMissingObjectDeleted = (setting: Setting) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([])
    const keeper = snapshotKeeperWith(
      recordingInto(calls),
      noAttributeAllowance,
    )(
      emptyHome,
      setting.state,
    )(setting.identity)
    yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const broken = "refs/tarlatan/s-1/op-8/end"
    const missing = Revision.make(String.repeat(objectIdLength)("1"))
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-8`)
    writeFileSync(`${setting.identity.commonDir}/${broken}`, `${missing}\n`)
    const alias = "refs/tarlatan/s-1/op-9/end"
    yield* git(setting.identity.path, "symbolic-ref", alias, broken)
    expect(yield* isSymbolic(setting, alias)).toBe(true)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    const deletions = Arr.filter(yield* Ref.get(calls), (args) =>
      Arr.contains(args, "-d"),
    )
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, broken)),
        Arr.takeRight(deletionArgCount),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", broken, missing]])
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, alias)),
        Arr.takeRight(deletionArgCount - 1),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", alias]])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* presentAt(`${setting.identity.commonDir}/${alias}`)).toBe(
      false,
    )
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "deletes a ref whose object is missing with its listed object id as " +
      "the old value, and a dangling symbolic ref with none (dogfood-8a4 " +
      "F1)",
    inSupervisor(missingObjectDeletedWithItsId),
    repositoryMillis,
  )
  it.effect(
    "deletes a symbolic alias that sorts after its target whose object " +
      "is missing with no old value, and the target with its listed id " +
      "(dogfood-8a4 re-review F1)",
    inSupervisor(aliasOfMissingObjectDeleted),
    repositoryMillis,
  )
})
