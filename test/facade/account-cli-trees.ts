// Real trees for `tl account`'s CLI cases (dogfood-40b1; review
// mxml0ey0-tof2hb F6): the constructed session's trees (account-trees.ts)
// made in the state's repository, and the trees that make git's reads
// unsupported there: a tree id git does not have, a blob in a tree's
// place, a gitlink beside the open tree's files, and a tree whose one
// path is not UTF-8, written as raw tree bytes.
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import {
  type Made,
  plain,
  treeOf,
  treeWithGitlink,
} from "../program/account-git-fixtures.ts"
import { bytesOf } from "../program/account-fake-git.ts"
import type { Trees } from "../program/account-trees.ts"
import { git } from "../runtime/git-repo.ts"

/** A tree's files: each path's text. */
type Files = Readonly<Record<string, string>>

/** One path and how it is made. */
type MadeEntry = readonly [string, Made]

/** The files of the tree kept at open. */
const openFiles: Files = { "a.txt": "a", "wip.txt": "1" }

/** The files of each of the constructed session's trees. */
const constructedFiles: { readonly [Name in keyof Trees]: Files } = {
  open: openFiles,
  implemented: { ...openFiles, "a.txt": "2" },
  reviewed: { ...openFiles, "a.txt": "2", "review.txt": "3" },
  changed: { ...openFiles, "a.txt": "4", "review.txt": "3" },
  corrected: { ...openFiles, "a.txt": "4", "b.txt": "5", "review.txt": "3" },
  gap: {
    ...openFiles,
    "a.txt": "4",
    "b.txt": "5",
    "c.txt": "6",
    "review.txt": "3",
  },
}

/** One path's text as a regular file. */
const plainEntry = ([path, text]: readonly [string, string]): MadeEntry => [
  path,
  plain(text),
]

/** `files` as regular files. */
const plainFiles = (files: Files): Readonly<Record<string, Made>> =>
  Object.fromEntries(Object.entries(files).map(plainEntry))

/** An object id git printed, as a revision. */
const revisionOf = (id: string) => Revision.make(id)

/** The tree of `files` in `repo`. */
const madeIn = (repo: string, files: Files) =>
  Effect.map(treeOf(repo, plainFiles(files)), revisionOf)

/** The constructed session's trees, made in `repo`. */
export const realTrees = (repo: string) =>
  Effect.gen(function* () {
    const made: Trees = {
      open: yield* madeIn(repo, constructedFiles.open),
      implemented: yield* madeIn(repo, constructedFiles.implemented),
      reviewed: yield* madeIn(repo, constructedFiles.reviewed),
      changed: yield* madeIn(repo, constructedFiles.changed),
      corrected: yield* madeIn(repo, constructedFiles.corrected),
      gap: yield* madeIn(repo, constructedFiles.gap),
    }
    return made
  })

/** A tree id git does not have. */
export const absentTree = Revision.make("0123456789".repeat(4))

/** A blob of `tree`, named where a tree belongs. */
export const blobFor = (repo: string, tree: Revision) =>
  Effect.map(git(repo, "rev-parse", `${tree}:a.txt`), revisionOf)

/** Where the gitlink is. */
const gitlinkPath = "sub"

/** The open tree's files with a gitlink beside them. */
export const gitlinkTree = (repo: string) =>
  Effect.map(
    treeWithGitlink(repo, plainFiles(openFiles), gitlinkPath),
    revisionOf,
  )

/** The byte 0xff, which UTF-8 never holds. */
const notUtf8Byte = 0xff

/** The base of an object id's digits. */
const hexadecimal = 16

/** An object id's hexadecimal digits as its bytes. */
const hexBytes = (hex: string) =>
  (hex.match(/../g) ?? []).map((pair) => parseInt(pair, hexadecimal))

/**
 * A tree whose one path, `a` and the byte 0xff, is not UTF-8: git's tree
 * entry `<mode> <name>` NUL and the blob's 20 id bytes, hashed as a tree.
 */
export const notUtf8Tree = (repo: string) =>
  Effect.gen(function* () {
    const source = `${repo}/.git/tree-source`
    writeFileSync(`${repo}/.git/blob-source`, "x")
    const blobId = yield* git(
      repo,
      "hash-object",
      "-w",
      `${repo}/.git/blob-source`,
    )
    writeFileSync(
      source,
      new Uint8Array([
        ...bytesOf("100644 a"),
        notUtf8Byte,
        0,
        ...hexBytes(blobId),
      ]),
    )
    const tree = yield* git(repo, "hash-object", "-t", "tree", "-w", source)
    return Revision.make(tree)
  })
