// `reflogDirectoriesOf`, `namesAsWritten`, `isLinkedGitDirOf` and
// `resolvedLooseRef`: the reflog directories to check, names as written, a
// linked git directory, and a loose ref git resolved by name.
import { describe, it, expect } from "@effect/vitest"
import { resolvedLooseRef } from "../../src/features/kept-refs.ts"
import {
  reflogDirectoriesOf,
  namesAsWritten,
  hasDotSegment,
  linkedCommonDirText,
  isLinkedGitDirOf,
} from "../../src/features/kept-ref-paths.ts"
import { Option } from "effect"
import { ListedRef } from "../../src/domain/kept-ref-reading.ts"
import { commit, tree } from "./kept-refs-fixtures.ts"

describe("reflogDirectoriesOf (review F5D)", () => {
  it(
    "starts at the logs directory itself and mirrors each guarded " +
      "directory under it",
    () => {
      expect(
        reflogDirectoriesOf([
          "refs/tarlatan/s-1/open",
          "refs/tarlatan/s-1/op-1/end",
        ]),
      ).toEqual([
        "logs",
        "logs/refs",
        "logs/refs/tarlatan",
        "logs/refs/tarlatan/s-1",
        "logs/refs/tarlatan/s-1/op-1",
      ])
    },
  )

  it(
    "checks the logs and logs/refs directories even when nothing is " +
      "listed",
    () => {
      expect(reflogDirectoriesOf([])).toEqual(["logs", "logs/refs"])
    },
  )
})

describe("namesAsWritten (review F5A)", () => {
  it("matches the same path, one trailing slash aside", () => {
    expect(namesAsWritten("/repo/.git", "/repo/.git")).toBe(true)
    expect(namesAsWritten("/repo/.git", "/repo/.git/")).toBe(true)
    expect(namesAsWritten("/repo/.git/", "/repo/.git")).toBe(true)
  })

  it(
    "refuses any . or .. segment, even " + "one that would lead back by name",
    () => {
      expect(namesAsWritten("/repo/.git", "/repo/.git/hop/..")).toBe(false)
      expect(namesAsWritten("/repo/.git", "/repo/./.git")).toBe(false)
      expect(namesAsWritten("/repo/../repo/.git", "/repo/../repo/.git")).toBe(
        false,
      )
      expect(hasDotSegment("/repo/.git/..")).toBe(true)
      expect(hasDotSegment("/repo/.git/..x/.y")).toBe(false)
    },
  )

  it("refuses another path, a relative one included", () => {
    expect(namesAsWritten("/repo/.git", "/elsewhere.git")).toBe(false)
    expect(namesAsWritten("/repo/.git", "repo/.git")).toBe(false)
    expect(namesAsWritten("/repo/.git", "/repo/.git//")).toBe(false)
  })
})

describe("isLinkedGitDirOf (review F5A)", () => {
  it(
    "accepts a git directory directly under the recorded common " +
      "directory's worktrees",
    () => {
      expect(linkedCommonDirText).toBe("../..")
      expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/w")).toBe(
        true,
      )
      expect(isLinkedGitDirOf("/repo/.git/", "/repo/.git/worktrees/w/")).toBe(
        true,
      )
    },
  )

  it(
    "refuses one nested deeper, outside, unnamed or with a . or .. " +
      "segment",
    () => {
      expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/w/x")).toBe(
        false,
      )
      expect(isLinkedGitDirOf("/repo/.git", "/other/.git/worktrees/w")).toBe(
        false,
      )
      expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/")).toBe(
        false,
      )
      expect(isLinkedGitDirOf("/repo/.git", "/repo/.git/worktrees/..")).toBe(
        false,
      )
      expect(
        isLinkedGitDirOf("/repo/.git", "/repo/.git/hop/../worktrees/w"),
      ).toBe(false)
      expect(isLinkedGitDirOf("/repo/.git", "/repo/.git")).toBe(false)
    },
  )
})

describe("resolvedLooseRef (review F3B)", () => {
  it("lists a loose name git resolved by name with its object and tree", () => {
    expect(
      resolvedLooseRef("refs/tarlatan/s-1/op-1/end", commit, Option.some(tree)),
    ).toEqual(
      Option.some(
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/end",
          object: commit,
          tree: Option.some(tree),
        }),
      ),
    )
  })

  it("gives none for a name that is no kept ref's", () => {
    expect(resolvedLooseRef("refs/heads/main", commit, Option.none())).toEqual(
      Option.none(),
    )
  })
})
