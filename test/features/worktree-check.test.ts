import { describe, it, expect } from "@effect/vitest"
import { Result, Option } from "effect"
import { WorktreeConditions } from "../../src/domain/worktree.ts"
import {
  check,
  directoryPrinting,
  directoryStat,
  entry,
  failedWith,
  gone,
  noRepository,
  owner,
  recorded,
} from "./worktree-check-fixtures.ts"

describe("checkWorktree (startup check)", () => {
  it("passes when the path is listed on refs/heads/<branch> and locked", () => {
    const good = entry({})
    expect(check([owner, good])).toEqual(Result.succeed(good))
  })

  it("passes when locked without a reason", () => {
    const good = entry({ lock: Option.some({ reason: Option.none() }) })
    expect(check([good])).toEqual(Result.succeed(good))
  })

  it("reports a missing path, and only that", () => {
    expect(check([owner])).toEqual(failedWith(WorktreeConditions.Listed))
  })

  it("reports a missing path on an empty listing", () => {
    expect(check([])).toEqual(failedWith(WorktreeConditions.Listed))
  })

  it("reports an unlocked worktree", () => {
    expect(check([entry({ lock: Option.none() })])).toEqual(
      failedWith(WorktreeConditions.Locked),
    )
  })

  it("reports a different branch", () => {
    const other = entry({ branch: Option.some("refs/heads/tarlatan/y") })
    expect(check([other])).toEqual(failedWith(WorktreeConditions.OnBranch))
  })

  it("does not accept the short branch name as the ref", () => {
    const short = entry({ branch: Option.some("tarlatan/x") })
    expect(check([short])).toEqual(failedWith(WorktreeConditions.OnBranch))
  })

  it("reports a detached worktree as not on the branch", () => {
    const detached = entry({ branch: Option.none(), detached: true })
    expect(check([detached])).toEqual(failedWith(WorktreeConditions.OnBranch))
  })

  it("reports every failing condition of a listed path", () => {
    const both = entry({
      branch: Option.none(),
      detached: true,
      lock: Option.none(),
    })
    expect(check([both])).toEqual(
      failedWith(WorktreeConditions.OnBranch, WorktreeConditions.Locked),
    )
  })

  it("matches the path exactly", () => {
    const nearby = entry({ path: `${recorded.path}/` })
    expect(check([nearby])).toEqual(failedWith(WorktreeConditions.Listed))
  })

  it("reports a directory that is gone, and not its identity", () => {
    expect(check([entry({})], gone)).toEqual(
      failedWith(WorktreeConditions.Present),
    )
  })

  it("reports a directory that is not a git worktree", () => {
    const plain = {
      stat: directoryStat,
      identity: Option.some({ gitDir: noRepository, commonDir: noRepository }),
    }
    expect(check([entry({})], plain)).toEqual(
      failedWith(WorktreeConditions.Identity),
    )
  })

  it("reports a directory with another git directory", () => {
    const other = directoryPrinting("/other/.git", "/other/.git")
    expect(check([entry({})], other)).toEqual(
      failedWith(WorktreeConditions.Identity),
    )
  })

  it(
    "reports a directory with the git directory but another common " +
      "directory",
    () => {
      const other = directoryPrinting(recorded.gitDir, "/other/.git")
      expect(check([entry({})], other)).toEqual(
        failedWith(WorktreeConditions.Identity),
      )
    },
  )
})
