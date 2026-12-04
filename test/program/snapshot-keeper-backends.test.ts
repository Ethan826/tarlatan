// The snapshot keeper per ref storage: reftable and files repositories, and a
// git that echoes `--show-ref-format` instead of answering.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { ListedRef, UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import {
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { type StartGit } from "../../src/runtime/git-runners.ts"
import { emptyHome, git, repositoryMillis } from "../runtime/git-repo.ts"
import {
  inSupervisor,
  reftableWithFilesWorktreeConfig,
  type Setting,
} from "./snapshot-setting.ts"
import {
  sessionId,
  keeperOf,
  complete,
  refsUnder,
  nowhere,
  isSymbolic,
  inReftable,
} from "./snapshot-keeper-fixtures.ts"

/**
 * In a reftable repository holding a kept ref and a dangling symbolic
 * ref, the listing shows the kept ref and says it is incomplete, naming
 * the storage; removing the session's refs deletes the kept ref, reports
 * nothing left, and the dangling symbolic ref, which no documented git
 * command lists there, remains (review 3 F3).
 */
const reftableListingIncomplete = (setting: Setting) =>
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
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    expect(yield* isSymbolic(setting, dangling)).toBe(true)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    const listing = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    expect(listing.entries).toEqual([
      new ListedRef({ ref: open.ref, object: commit, tree: Option.some(tree) }),
    ])
    expect(Option.getOrElse(listing.incomplete, () => "")).toContain(
      "reftable storage",
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(true)
    expect(yield* refsUnder(setting, nowhere)).toEqual([])
    const after = yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity)
    expect(after.entries).toEqual([])
    expect(Option.isSome(after.incomplete)).toBe(true)
  })

/**
 * The process call of a git that predates `--show-ref-format`, as 2.43
 * does (review F3C): it echoes the argument and exits 0; every other
 * command runs for real.
 */
const echoingRefFormat: StartGit = (invocation) =>
  Arr.contains(invocation.args, "--show-ref-format")
    ? Effect.succeed({ exitCode: 0, stdout: "--show-ref-format\n", stderr: "" })
    : startGit(invocation)

/**
 * In a files repository, a git that echoes `--show-ref-format` still lists
 * completely (review F3C): the backend is read from the repository's own
 * config, where nothing sets it, so the loose refs are read, the dangling
 * symbolic ref is listed as unresolved, and removing the session's refs
 * deletes it.
 */
const echoedFormatReadsFiles = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = snapshotKeeperWith(echoingRefFormat, noAttributeAllowance)(
      emptyHome,
      setting.state,
    )(setting.identity)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(echoingRefFormat)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(
      yield* listKeptRefsWith(echoingRefFormat)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * In a reftable repository, a git that echoes `--show-ref-format` reads
 * the backend from the repository's own config (review F3C), not merged
 * config, so the listing is still incomplete even when the worktree's
 * `config.worktree` claims files.
 */
const echoedFormatReadsReftable = (setting: Setting) =>
  Effect.gen(function* () {
    const listing = yield* listKeptRefsWith(echoingRefFormat)(emptyHome)(
      setting.identity,
    )
    expect(listing.entries).toEqual([])
    expect(Option.getOrElse(listing.incomplete, () => "")).toContain(
      "reftable storage",
    )
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "in a reftable repository, lists the kept ref, marks the listing " +
      "incomplete, and removes what it lists (review 3 F3)",
    inReftable(reftableListingIncomplete),
    repositoryMillis,
  )
  it.effect(
    "asks git for its ref storage, so a reftable repository whose " +
      "config.worktree claims files still lists as incomplete (review 3 F3 " +
      "re-review)",
    inReftable(reftableListingIncomplete, reftableWithFilesWorktreeConfig),
    repositoryMillis,
  )
  it.effect(
    "with a git that echoes --show-ref-format, lists a files repository " +
      "completely and removes its dangling ref (review F3C)",
    inSupervisor(echoedFormatReadsFiles),
    repositoryMillis,
  )
  it.effect(
    "with a git that echoes --show-ref-format, reads reftable from the " +
      "repository's own config (review F3C)",
    inReftable(echoedFormatReadsReftable),
    repositoryMillis,
  )
  it.effect(
    "with a git that echoes --show-ref-format, ignores config.worktree's " +
      "claim of files (review F3C)",
    inReftable(echoedFormatReadsReftable, reftableWithFilesWorktreeConfig),
    repositoryMillis,
  )
})
