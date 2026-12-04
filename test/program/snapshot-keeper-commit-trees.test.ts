// The snapshot keeper lists a commit whose tree object is missing, one stored
// in ISO-8859-1 and one whose parent is missing, by the tree id it records.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, String } from "effect"
import { Hex } from "effect/encoding"
import { writeFileSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { ListedRef } from "../../src/domain/kept-ref-reading.ts"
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
} from "./snapshot-keeper-fixtures.ts"

/**
 * A kept ref whose commit exists but whose tree object is missing is
 * listed with the tree id the commit records (dogfood-8a4 F2), beside a
 * kept commit, and removing the session's refs deletes both.
 */
const missingTreeKeepsRecordedId = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const missingTree = Revision.make(String.repeat(objectIdLength)("2"))
    const commitFile = `${setting.state}/orphan-commit`
    writeFileSync(
      commitFile,
      `tree ${missingTree}\nparent ${setting.base}\nauthor t <t@invalid> ` +
        `0 +0000\ncommitter t <t@invalid> 0 +0000\n\nno tree\n`,
    )
    const orphan = Revision.make(
      yield* git(
        setting.identity.path,
        "hash-object",
        "-t",
        "commit",
        "-w",
        commitFile,
      ),
    )
    const treeless = "refs/tarlatan/s-1/op-5/end"
    yield* git(setting.identity.path, "update-ref", treeless, orphan)
    const lookup = yield* cleanRun(setting.identity.path, [
      "rev-parse",
      "--verify",
      "--quiet",
      `${orphan}^{tree}`,
    ])
    expect(lookup.exitCode).not.toBe(0)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: treeless,
          object: orphan,
          tree: Option.some(missingTree),
        }),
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

/**
 * The byte of `é` in ISO-8859-1, in hex, which is no valid UTF-8 on its own.
 */
const latin1SmallEAcuteHex = "e9"

/**
 * A kept ref whose commit is stored in ISO-8859-1, with an `encoding`
 * header and a message byte that is no valid UTF-8, is listed with the
 * tree id the commit records, beside a kept commit, and removing the
 * session's refs deletes both (dogfood-8a4 re-review 2 F1): the tree id is
 * asked for alone, never read from the raw commit, which the process call
 * would refuse as undecodable output.
 */
const legacyEncodedCommitListed = (setting: Setting) =>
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
    const header =
      `tree ${baseTree}\nparent ${setting.base}\nauthor t <t@invalid> 0 ` +
      `+0000\ncommitter t <t@invalid> 0 +0000\nencoding ISO-8859-1\n\ncaf`
    const bytes = yield* Effect.fromResult(
      Hex.decode(
        `${Hex.encode(header)}${latin1SmallEAcuteHex}${Hex.encode("\n")}`,
      ),
    )
    const commitFile = `${setting.state}/latin1-commit`
    writeFileSync(commitFile, bytes)
    const legacy = Revision.make(
      yield* git(
        setting.identity.path,
        "hash-object",
        "-t",
        "commit",
        "-w",
        commitFile,
      ),
    )
    const encoded = "refs/tarlatan/s-1/op-5/end"
    yield* git(setting.identity.path, "update-ref", encoded, legacy)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: encoded,
          object: legacy,
          tree: Option.some(baseTree),
        }),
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

/**
 * A kept ref whose commit is readable but whose parent object is missing
 * is listed with the tree id the commit records, beside a kept commit,
 * and removing the session's refs deletes both (dogfood-8a5 F1): the
 * recorded-tree lookup reads that one commit and never its parent.
 */
const missingParentKeepsRecordedTree = (setting: Setting) =>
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
    const missingParent = Revision.make(String.repeat(objectIdLength)("3"))
    const commitFile = `${setting.state}/parentless-commit`
    writeFileSync(
      commitFile,
      `tree ${baseTree}\nparent ${missingParent}\nauthor t <t@invalid> 0 ` +
        `+0000\ncommitter t <t@invalid> 0 +0000\n\nno parent\n`,
    )
    const orphan = Revision.make(
      yield* git(
        setting.identity.path,
        "hash-object",
        "-t",
        "commit",
        "-w",
        commitFile,
      ),
    )
    const parentless = "refs/tarlatan/s-1/op-5/end"
    yield* git(setting.identity.path, "update-ref", parentless, orphan)
    const parentLookup = yield* cleanRun(setting.identity.path, [
      "cat-file",
      "-e",
      missingParent,
    ])
    expect(parentLookup.exitCode).not.toBe(0)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: parentless,
          object: orphan,
          tree: Option.some(baseTree),
        }),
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

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "lists a commit whose tree object is missing with the tree id it " +
      "records, and removes it (dogfood-8a4 F2)",
    inSupervisor(missingTreeKeepsRecordedId),
    repositoryMillis,
  )
  it.effect(
    "lists a commit stored in ISO-8859-1 with the tree id it records, " +
      "and removes it (dogfood-8a4 re-review 2 F1)",
    inSupervisor(legacyEncodedCommitListed),
    repositoryMillis,
  )
  it.effect(
    "lists a readable commit whose parent object is missing with the " +
      "tree id it records, and removes it (dogfood-8a5 F1)",
    inSupervisor(missingParentKeepsRecordedTree),
    repositoryMillis,
  )
})
