// `identifyWorktree` over paths: a deleted directory, an unrelated directory,
// another repository and a file at the path each report their own identity,
// and an unsearchable parent fails with `PathUnreadable`.
// Split from worktree.test.ts; its full header is in
// worktree-identify-reports.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { decodeWorktreeList } from "../../src/format/worktree-list.ts"
import { listWorktreesWith } from "../../src/runtime/worktree.ts"
import type { WorktreeCreated } from "../../src/domain/events.ts"
import { WorktreeConditions } from "../../src/domain/worktree.ts"
import { PathUnreadable } from "../../src/domain/worktree-errors.ts"
import {
  cleanRun,
  git,
  repositoryMillis,
  withRepo,
  withUnsearchable,
} from "../runtime/git-repo.ts"
import {
  identifyWorktree,
  createdAt,
  created,
  failedWith,
} from "./worktree-identify-fixtures.ts"

/**
 * The recorded path's entry in a fresh `-z` listing, read from the common
 * directory.
 */
const listedEntry = (worktree: WorktreeCreated) =>
  Effect.map(listWorktreesWith(cleanRun)(worktree.commonDir), (text) =>
    Result.map(decodeWorktreeList(text), (entries) =>
      entries.find((entry) => entry.path === worktree.path),
    ),
  )

const reportsDeletedDirectory = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    rmSync(worktree.path, { recursive: true, force: true })
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.Present),
    )
    const entry = yield* listedEntry(worktree)
    expect(Result.map(entry, (found) => found?.lock)).toEqual(
      Result.succeed(Option.some({ reason: Option.some("tarlatan") })),
    )
  })

const reportsUnrelatedDirectory = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    rmSync(worktree.path, { recursive: true, force: true })
    mkdirSync(worktree.path)
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.Identity),
    )
  })

const reportsOtherRepository = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    rmSync(worktree.path, { recursive: true, force: true })
    yield* git(dir, "init", "--quiet", "-b", "tarlatan/t", worktree.path)
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.Identity),
    )
  })

const reportsFileAtPath = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const worktree = yield* created(dir, owner)
    rmSync(worktree.path, { recursive: true, force: true })
    writeFileSync(worktree.path, "not a worktree")
    expect(yield* Effect.flip(identifyWorktree(worktree))).toEqual(
      failedWith(worktree)(WorktreeConditions.Present),
    )
  })

/**
 * The path and reason of a `PathUnreadable` failure; none for any other
 * failure.
 */
const unreadable = (failure: unknown) =>
  Schema.is(PathUnreadable)(failure)
    ? Option.some({ path: failure.path, reason: failure.reason })
    : Option.none()

const reportsUnreadableDirectory = (dir: string, owner: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/locked`)
    const worktree = yield* createdAt(owner, `${dir}/locked/worktree`)
    const refused = yield* withUnsearchable(
      `${dir}/locked`,
      Effect.flip(identifyWorktree(worktree)),
    )
    expect(Option.map(unreadable(refused), (failure) => failure.path)).toEqual(
      Option.some(worktree.path),
    )
    expect(
      Option.map(unreadable(refused), (failure) => failure.reason),
    ).toEqual(Option.some(expect.stringContaining("EACCES")))
  })

describe("identifyWorktree (startup check)", () => {
  it.effect(
    "reports a deleted directory; the locked registration stays listed",
    () => withRepo(reportsDeletedDirectory),
    repositoryMillis,
  )
  it.effect(
    "reports an unrelated directory at the path as the wrong identity",
    () => withRepo(reportsUnrelatedDirectory),
    repositoryMillis,
  )
  it.effect(
    "reports another repository at the path as the wrong identity",
    () => withRepo(reportsOtherRepository),
    repositoryMillis,
  )
  it.effect(
    "reports a file at the path as no directory present",
    () => withRepo(reportsFileAtPath),
    repositoryMillis,
  )
  it.effect(
    "fails with PathUnreadable, not directory-present, under an " +
      "unsearchable parent",
    () => withRepo(reportsUnreadableDirectory),
    repositoryMillis,
  )
})
