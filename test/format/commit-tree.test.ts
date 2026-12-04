// The decoder of the tree a commit records, from `git cat-file commit
// <commit>` (dogfood-8a4 F2): the id on the first line, `tree <id>`,
// whether the tree object exists or not; any other first line, or output
// with no line, is undecodable.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { decodeCommitTree } from "../../src/format/commit-tree.ts"

const tree = Revision.make("4b825dc642cb6eb9a060e54bf8d69288fbe24904")
const parent = Revision.make("0123456789abcdef0123456789abcdef01234567")

/** A raw commit as `cat-file commit` prints it, recording `tree`. */
const rawCommit =
  `tree ${tree}\nparent ${parent}\nauthor a <a@x> 0 ` +
  `+0000\ncommitter a <a@x> 0 +0000\n\nkept\n`

describe("decodeCommitTree", () => {
  it("decodes the tree id on a commit's first line", () => {
    expect(decodeCommitTree(rawCommit)).toEqual(Result.succeed(tree))
  })

  it(
    "refuses a first line that is not the tree, a bad tree id, and output " +
      "with no line",
    () => {
      expect(
        Result.isFailure(decodeCommitTree(`parent ${parent}\ntree ${tree}\n`)),
      ).toBe(true)
      expect(
        Result.isFailure(decodeCommitTree(`tree xyz\nparent ${parent}\n`)),
      ).toBe(true)
      expect(Result.isFailure(decodeCommitTree(`tree ${tree} \n`))).toBe(true)
      expect(Result.isFailure(decodeCommitTree(`tree ${tree}`))).toBe(true)
      expect(Result.isFailure(decodeCommitTree(""))).toBe(true)
    },
  )
})
