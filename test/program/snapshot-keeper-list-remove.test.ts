// The snapshot keeper lists every kept ref with its tree and removes exactly
// the session's, and skips a name holding a newline.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen, KeptAtStart } from "../../src/domain/kept-points.ts"
import { ListedRef, UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import { SessionId } from "../../src/domain/session.ts"
import { listKeptRefsWith } from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { emptyHome, git, repositoryMillis } from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import {
  sessionId,
  keeperOf,
  complete,
  refsUnder,
  nowhere,
  isSymbolic,
} from "./snapshot-keeper-fixtures.ts"

const removedAndListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const other = SessionId.make("s-2")
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const start = yield* keeper.keep(open.tree, {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-1") }),
      base: setting.base,
    })
    const otherOpen = yield* keeper.keep(open.tree, {
      sessionId: other,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    yield* git(
      setting.identity.path,
      "update-ref",
      "refs/tarlatan/s-1/op-9/end",
      setting.base,
    )
    const listed = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    const commitOf = (ref: string) =>
      Effect.map(git(setting.identity.path, "rev-parse", ref), (id) =>
        Revision.make(id),
      )
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(listed).toEqual(
      complete([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/start",
          object: yield* commitOf(start.ref),
          tree: Option.some(start.tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-9/end",
          object: setting.base,
          tree: Option.some(baseTree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: yield* commitOf(open.ref),
          tree: Option.some(open.tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-2/open",
          object: yield* commitOf(otherOpen.ref),
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([
      "refs/tarlatan/s-2/open",
    ])
    expect(yield* git(setting.identity.path, "rev-parse", "HEAD")).toBe(
      setting.base,
    )
  })

const nonCommitListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const blob = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}:a.txt`),
    )
    yield* git(
      setting.identity.path,
      "update-ref",
      "refs/tarlatan/s-1/op-7/end",
      baseTree,
    )
    yield* git(
      setting.identity.path,
      "update-ref",
      "refs/tarlatan/s-1/op-8/end",
      blob,
    )
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-7/end",
          object: baseTree,
          tree: Option.none(),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-8/end",
          object: blob,
          tree: Option.none(),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

/**
 * A file under the session's prefix whose name holds a newline: no valid ref
 * name, so no ref.
 */
const newlineName = "bad\nname"

const nonRefFileSkipped = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    const nonRef =
      `${setting.identity.commonDir}/refs/` + `tarlatan/s-1/${newlineName}`
    writeFileSync(nonRef, `${setting.base}\n`)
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
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(existsSync(nonRef)).toBe(true)
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "lists every kept ref with its tree and removes exactly the session's",
    inSupervisor(removedAndListed),
    repositoryMillis,
  )
  it.effect(
    "lists a ref that points at a tree or a blob with no tree beside a " +
      "kept commit, and removes it",
    inSupervisor(nonCommitListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "skips a file under the prefix whose name holds a newline, failing " +
      "neither the listing nor the removal (review 3 F4)",
    inSupervisor(nonRefFileSkipped),
    repositoryMillis,
  )
})
