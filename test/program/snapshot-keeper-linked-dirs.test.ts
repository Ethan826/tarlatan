// The snapshot keeper deletes nothing through a linked directory: a link at the
// session's directory, the refs directory or the `commondir` file.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, String } from "effect"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { listKeptRefsWith } from "../../src/program/snapshot-keeper.ts"
import { startGit } from "../../src/runtime/git.ts"
import { emptyHome, git, repositoryMillis } from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import {
  sessionId,
  keeperOf,
  refsUnder,
  supervisorBranch,
  presentAt,
  branchRoot,
} from "./snapshot-keeper-fixtures.ts"

/**
 * The session's directory under `refs/tarlatan/` is a symbolic link to
 * `refs/heads` (review F3A): the branches read as refs of the session, and
 * removing the session's refs deletes none of them, returning every listed
 * ref as still there.
 */
const linkedSessionDirectoryRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const branches = yield* refsUnder(setting, branchRoot)
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan`)
    symlinkSync(
      `${setting.identity.commonDir}/refs/heads`,
      `${setting.identity.commonDir}/refs/tarlatan/s-1`,
    )
    const throughLink = Arr.map(
      branches,
      (branch) =>
        `refs/tarlatan/s-1/${String.slice(String.length(branchRoot))(branch)}`,
    )
    expect(throughLink).toContain("refs/tarlatan/s-1/tarlatan/t")
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual(throughLink)
    expect(yield* refsUnder(setting, branchRoot)).toEqual(branches)
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
  })

/**
 * The worktree's `commondir` file names another repository whose
 * `refs/tarlatan/s-1` is a symbolic link to its `refs/heads` (review F4A):
 * git takes the files backend's ref root from that file despite the
 * pinned `GIT_COMMON_DIR`, so the pinned listing reads the other
 * repository's branch as a ref of the session, while the recorded common
 * directory has no `refs/tarlatan` at all. Removing the session's refs
 * deletes nothing, returns the listed ref, and the branch survives.
 */
const elsewhereRefRootRefused = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* git(dir, "init", "--quiet", "--bare", "elsewhere.git")
    const elsewhere = `${dir}/elsewhere.git`
    const branchFile = `${elsewhere}/refs/heads/keep`
    writeFileSync(branchFile, `${setting.base}\n`)
    mkdirSync(`${elsewhere}/refs/tarlatan`)
    symlinkSync(`${elsewhere}/refs/heads`, `${elsewhere}/refs/tarlatan/s-1`)
    writeFileSync(`${setting.identity.gitDir}/commondir`, `${elsewhere}\n`)
    const throughLink = "refs/tarlatan/s-1/keep"
    expect(
      yield* presentAt(`${setting.identity.commonDir}/refs/tarlatan`),
    ).toBe(false)
    const listed = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    expect(Arr.map(listed.entries, (entry) => entry.ref)).toEqual([throughLink])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([throughLink])
    expect(readFileSync(branchFile, "utf8")).toBe(`${setting.base}\n`)
  })

/**
 * The refs directory itself is a symbolic link to the real one (review
 * F4A): the kept ref's own directories are no links, yet removing the
 * session's refs deletes nothing and returns the kept ref, which still
 * points at its commit.
 */
const linkedRefsDirectoryRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const commit = yield* git(setting.identity.path, "rev-parse", open.ref)
    const refs = `${setting.identity.commonDir}/refs`
    renameSync(refs, `${refs}-real`)
    symlinkSync(`${refs}-real`, refs)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([open.ref])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([open.ref])
    expect(yield* git(setting.identity.path, "rev-parse", open.ref)).toBe(
      commit,
    )
  })

/**
 * The worktree's `commondir` file names the recorded common directory
 * through a symbolic link followed by `..` (review F5A): `hop` inside the
 * recorded common directory links into another repository, so
 * `<commonDir>/hop/..` reads as the recorded directory by name, while git,
 * which resolves the link before the `..`, takes its refs from the other
 * repository, whose `refs/tarlatan/s-1` links to its `refs/heads`.
 * Removing the session's refs deletes nothing, returns the listed ref, and
 * the branch there survives.
 */
const linkThenParentRefused = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* git(dir, "init", "--quiet", "--bare", "elsewhere.git")
    const elsewhere = `${dir}/elsewhere.git`
    const branchFile = `${elsewhere}/refs/heads/keep`
    writeFileSync(branchFile, `${setting.base}\n`)
    mkdirSync(`${elsewhere}/refs/tarlatan`)
    symlinkSync(`${elsewhere}/refs/heads`, `${elsewhere}/refs/tarlatan/s-1`)
    const hop = `${setting.identity.commonDir}/hop`
    mkdirSync(`${elsewhere}/inner`)
    symlinkSync(`${elsewhere}/inner`, hop)
    writeFileSync(`${setting.identity.gitDir}/commondir`, `${hop}/..\n`)
    const throughLink = "refs/tarlatan/s-1/keep"
    expect(
      yield* presentAt(`${setting.identity.commonDir}/refs/tarlatan`),
    ).toBe(false)
    const listed = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    expect(Arr.map(listed.entries, (entry) => entry.ref)).toEqual([throughLink])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([throughLink])
    expect(readFileSync(branchFile, "utf8")).toBe(`${setting.base}\n`)
  })

/**
 * The session's directory under `logs/refs/tarlatan/` is a symbolic link
 * to `logs/refs/heads`, where a branch named `open` keeps its reflog
 * (review F5D): git unlinks a ref's reflog before it deletes the ref, so
 * deleting the session's `open` would unlink the branch's reflog. Removing
 * the session's refs deletes nothing, returns the kept ref, which still
 * points at its commit, and the branch's reflog is unchanged.
 */
const linkedReflogDirectoryRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const commit = yield* git(setting.identity.path, "rev-parse", open.ref)
    yield* git(
      setting.identity.path,
      "branch",
      "--create-reflog",
      "open",
      setting.base,
    )
    const logs = `${setting.identity.commonDir}/logs`
    const branchLog = `${logs}/refs/heads/open`
    const before = readFileSync(branchLog, "utf8")
    expect(yield* presentAt(`${logs}/refs/tarlatan`)).toBe(false)
    mkdirSync(`${logs}/refs/tarlatan`)
    symlinkSync(`${logs}/refs/heads`, `${logs}/refs/tarlatan/s-1`)
    expect(existsSync(`${logs}/refs/tarlatan/s-1/open`)).toBe(true)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([open.ref])
    expect(readFileSync(branchLog, "utf8")).toBe(before)
    expect(yield* git(setting.identity.path, "rev-parse", open.ref)).toBe(
      commit,
    )
  })

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "deletes nothing when the session's directory is a symbolic link to " +
      "refs/heads, and returns every listed ref (review F3A)",
    inSupervisor(linkedSessionDirectoryRefused),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the worktree's commondir file names another " +
      "ref root, and the branch there survives (review F4A)",
    inSupervisor(elsewhereRefRootRefused),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the refs directory itself is a symbolic link, " +
      "and returns the kept ref (review F4A)",
    inSupervisor(linkedRefsDirectoryRefused),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the commondir file reaches the common " +
      "directory through a link and then .., and the branch git reads " +
      "there survives (review F5A)",
    inSupervisor(linkThenParentRefused),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the session's reflog directory is a symbolic " +
      "link to logs/refs/heads, and the branch's reflog survives (review " +
      "F5D)",
    inSupervisor(linkedReflogDirectoryRefused),
    repositoryMillis,
  )
})
