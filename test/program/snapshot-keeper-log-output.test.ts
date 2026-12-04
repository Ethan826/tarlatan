// The snapshot keeper over the recorded-tree command: an ordinary kept commit
// lists and removes, and malformed output fails the listing.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { noAttributeAllowance } from "../../src/domain/attribute-allowance.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { ListedRef } from "../../src/domain/kept-ref-reading.ts"
import {
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { type StartGit } from "../../src/runtime/git-runners.ts"
import { emptyHome, git, repositoryMillis } from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import {
  sessionId,
  keeperOf,
  complete,
  refsUnder,
} from "./snapshot-keeper-fixtures.ts"

/**
 * In a repository whose config sets `i18n.logOutputEncoding` to UTF-16LE,
 * which is not ASCII-compatible, an ordinary kept commit is still listed
 * with its tree, and removing the session's refs deletes it (dogfood-8a5
 * F2): the recorded-tree lookup forces its output to UTF-8.
 */
const utf16LogEncodingListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    yield* git(
      setting.identity.path,
      "config",
      "i18n.logOutputEncoding",
      "UTF-16LE",
    )
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

/** The malformed tree id a git could print for the recorded-tree command. */
const malformedTreeOutput = "tree xyz\n"

/**
 * The process call of a git whose recorded-tree command (`log
 * --format=%T`) exits 0 printing {@link malformedTreeOutput}; every other
 * command runs for real.
 */
const malformedRecordedTree: StartGit = (invocation) =>
  Arr.contains(invocation.args, "--format=%T")
    ? Effect.succeed({ exitCode: 0, stdout: malformedTreeOutput, stderr: "" })
    : startGit(invocation)

/**
 * Malformed output from the recorded-tree command, through the lookup the
 * keeper uses, fails the listing with the command in its reason, and the
 * close deletes nothing and returns the session's prefix (dogfood-8a5 F3,
 * the malformed-tree case of `test/format/ref-listing.test.ts`).
 */
const malformedRecordedTreeRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const open = yield* keeperOf(setting).takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const failed = yield* Effect.flip(
      listKeptRefsWith(malformedRecordedTree)(emptyHome)(setting.identity),
    )
    expect(failed.reason).toContain("--format=%T")
    const keeper = snapshotKeeperWith(
      malformedRecordedTree,
      noAttributeAllowance,
    )(
      emptyHome,
      setting.state,
    )(setting.identity)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([
      "refs/tarlatan/s-1/",
    ])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([open.ref])
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "lists and removes an ordinary kept commit when " +
      "i18n.logOutputEncoding is UTF-16LE (dogfood-8a5 F2)",
    inSupervisor(utf16LogEncodingListed),
    repositoryMillis,
  )
  it.effect(
    "refuses malformed output of the recorded-tree command, failing the " +
      "listing and deleting nothing (dogfood-8a5 F3)",
    inSupervisor(malformedRecordedTreeRefused),
    repositoryMillis,
  )
})
