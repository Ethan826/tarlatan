// `tl account`'s read of one link against real git (dogfood-40b1 ruling 4;
// new behavior): `diff-tree -r -z --raw --no-abbrev -M` with both full ids,
// a rename's two paths, and a rename, an edit and a deletion of one file
// composing to its deletion; a mode-only change; two empty files never
// paired; two names a lossy decoding would merge kept as two; a path
// changed and changed back; a changed gitlink unsupported; and a missing
// tree and a failed read as reasons of their own. Counterexamples:
// abbreviated ids; `--no-renames`; the empty blob paired; a missing object
// read as no change.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"
import {
  SelfCheckResults,
  TransitionKinds,
  UnsupportedReasons,
} from "../../src/domain/account-vocabularies.ts"
import type { PathTransition } from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import type { LinkRead } from "../../src/features/account.ts"
import { selfCheck } from "../../src/features/account-check.ts"
import { shownTransitions } from "../../src/features/account-transitions.ts"
import { accountGitWith, linkRead } from "../../src/program/account-git.ts"
import { startGitBytes } from "../../src/runtime/git.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import {
  emptyHome,
  git,
  repositoryMillis,
  withRepo,
} from "../runtime/git-repo.ts"
import {
  keepNames,
  plain,
  runnable,
  treeOf,
  treeWithGitlink,
} from "./account-git-fixtures.ts"

/** A text long enough for git to find a rename with an edit. */
const long = "a line of text\n".repeat(40)

/** The code point of an e with an acute accent, composed (NFC). */
const composedAccent = 0xe9

/** The code point of a combining acute accent (NFD). */
const combiningAccent = 0x301

/** One name with its accent composed. */
const composed = `caf${String.fromCodePoint(composedAccent)}.txt`

/** The same name with its accent decomposed. */
const decomposed = `cafe${String.fromCodePoint(combiningAccent)}.txt`

/** The account's git in `repo`. */
const gitIn = (repo: string) =>
  accountGitWith(startGitBytes)(emptyHome)(`${repo}/.git`)

/** A read's changes as the account shows them. */
const shown = (read: LinkRead) => Result.flatMap(read, shownTransitions)

/** The account's read of `from` to `to` in `repo`, as shown. */
const readIn = (repo: string) => {
  const readOf = linkRead(gitIn(repo), strictUtf8)
  return (from: string, to: string) =>
    Effect.map(readOf(Revision.make(from), Revision.make(to)), shown)
}

/** The changes of a read, which must have gone through. */
const changesOf = (read: LinkRead): ReadonlyArray<PathTransition> => {
  expect(Result.isSuccess(read)).toBe(true)
  return Result.getOrElse(read, () => [])
}

/** The reason of a read that failed, or null. */
const reasonOf = (read: LinkRead) =>
  Result.isFailure(read) ? read.failure.reason : null

/** The kinds of a read's changes. */
const kindsOf = (changes: ReadonlyArray<PathTransition>) =>
  changes.map((each) => each.kind)

const renameEditDelete = (dir: string, repo: string) =>
  Effect.gen(function* () {
    const read = readIn(repo)
    const t0 = yield* treeOf(repo, {
      "a.txt": plain(long),
      "k.txt": plain("k"),
    })
    const t1 = yield* treeOf(repo, {
      "b.txt": plain(long),
      "k.txt": plain("k"),
    })
    const t2 = yield* treeOf(repo, {
      "b.txt": plain(`${long}more\n`),
      "k.txt": plain("k"),
    })
    const t3 = yield* treeOf(repo, { "k.txt": plain("k") })
    const links = [
      changesOf(yield* read(t0, t1)),
      changesOf(yield* read(t1, t2)),
      changesOf(yield* read(t2, t3)),
    ]
    expect(links.map(kindsOf)).toEqual([
      [TransitionKinds.Renamed],
      [TransitionKinds.Modified],
      [TransitionKinds.Deleted],
    ])
    expect(links[0]?.[0]).toMatchObject({ fromPath: "a.txt", toPath: "b.txt" })
    for (const each of links.flat()) {
      expect(each.fromId).toMatch(/^[0-9a-f]{40}$/)
      expect(each.toId).toMatch(/^[0-9a-f]{40}$/)
    }
    const whole = changesOf(yield* read(t0, t3))
    expect(selfCheck(links.flat(), whole).result).toBe(SelfCheckResults.Passed)
    const edited = changesOf(yield* read(t0, t2))
    expect(edited).toMatchObject([
      { kind: TransitionKinds.Renamed, fromPath: "a.txt", toPath: "b.txt" },
    ])
    expect(edited[0]?.fromId).not.toBe(edited[0]?.toId)
  })

const modesAndEmptyFiles = (dir: string, repo: string) =>
  Effect.gen(function* () {
    const read = readIn(repo)
    const t0 = yield* treeOf(repo, {
      "run.sh": plain("x"),
      "old/.keep": plain(""),
    })
    const t1 = yield* treeOf(repo, {
      "run.sh": runnable("x"),
      "new/__init__.py": plain(""),
    })
    const changes = changesOf(yield* read(t0, t1))
    expect(changes).toHaveLength(3)
    expect(new Set(kindsOf(changes))).toEqual(
      new Set([
        TransitionKinds.Added,
        TransitionKinds.Deleted,
        TransitionKinds.ModeOnly,
      ]),
    )
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ toPath: "new/__init__.py" }),
        expect.objectContaining({ fromPath: "old/.keep" }),
        expect.objectContaining({ fromMode: "100644", toMode: "100755" }),
      ]),
    )
  })

const namesAndBackAgain = (dir: string, repo: string) =>
  Effect.gen(function* () {
    yield* keepNames(repo)
    const read = readIn(repo)
    const t0 = yield* treeOf(repo, { "k.txt": plain("k") })
    const t1 = yield* treeOf(repo, {
      [composed]: plain("1"),
      [decomposed]: plain("2"),
      "k.txt": plain("k"),
    })
    const added = changesOf(yield* read(t0, t1)).map((each) => each.toPath)
    expect(new Set(added)).toEqual(new Set([composed, decomposed]))
    const t2 = yield* treeOf(repo, { "k.txt": plain("changed") })
    const there = changesOf(yield* read(t0, t2))
    const back = changesOf(yield* read(t2, t0))
    expect([there.length, back.length]).toEqual([1, 1])
    expect(selfCheck([...there, ...back], []).result).toBe(
      SelfCheckResults.Passed,
    )
  })

const unsupportedReads = (dir: string, repo: string) =>
  Effect.gen(function* () {
    const read = readIn(repo)
    const t0 = yield* treeOf(repo, { "k.txt": plain("k") })
    const linked = yield* treeWithGitlink(repo, { "k.txt": plain("k") }, "sub")
    expect(reasonOf(yield* read(t0, linked))).toBe(
      UnsupportedReasons.GitlinkChanged,
    )
    const absent = "0123456789".repeat(4)
    expect(reasonOf(yield* read(t0, absent))).toBe(
      UnsupportedReasons.TreeMissing,
    )
    const blob = yield* git(repo, "rev-parse", `${t0}:k.txt`)
    expect(reasonOf(yield* read(t0, blob))).toBe(UnsupportedReasons.ReadFailed)
  })

describe("tl account's git read", () => {
  it.live(
    "composes a rename, an edit and a deletion, with full ids",
    () => withRepo(renameEditDelete),
    repositoryMillis,
  )

  it.live(
    "shows a mode-only change, and never pairs two empty files",
    () => withRepo(modesAndEmptyFiles),
    repositoryMillis,
  )

  it.live(
    "keeps two forms of one name apart, and a path changed back",
    () => withRepo(namesAndBackAgain),
    repositoryMillis,
  )

  it.live(
    "refuses a changed gitlink, a missing tree and a failed read",
    () => withRepo(unsupportedReads),
    repositoryMillis,
  )
})
