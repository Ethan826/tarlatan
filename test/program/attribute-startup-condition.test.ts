// The startup check's attribute condition: a recorded revision that
// gained a `.gitattributes` with content, an `info/attributes` written
// after creation and a `core.attributesFile` set after creation are
// refused; a working tree's uncommitted `.gitattributes` is not read.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import {
  AttributeRefusalReasons as Reasons,
  AttributeSources as Sources,
} from "../../src/domain/attributes.ts"
import { WorktreeCreated } from "../../src/domain/events.ts"
import { Revision } from "../../src/domain/ids.ts"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import {
  createWorktree,
  identifyWorktree,
  request,
} from "./git-hazard-fixtures.ts"
import { commitAttributes, kinds, refusalsOf } from "./attribute-fixtures.ts"

/** The recorded worktree with `base` in place of its own. */
const withBase = (created: WorktreeCreated, base: Revision) =>
  new WorktreeCreated({
    path: created.path,
    branch: created.branch,
    gitDir: created.gitDir,
    commonDir: created.commonDir,
    base,
  })

const refusesGainedAttributes = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const created = yield* createWorktree(request(owner, dir))
    yield* commitAttributes(created.path, ".gitattributes", "*.bin -diff\n")
    const base = Revision.make(yield* git(created.path, "rev-parse", "HEAD"))
    const refusals = yield* refusalsOf(
      identifyWorktree(withBase(created, base)),
    )
    expect(
      refusals.map((each) => [each.source, each.reason, each.detail]),
    ).toEqual([[Sources.Tree, Reasons.Content, "*.bin -diff"]])
  })

const refusesLaterInfo = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const created = yield* createWorktree(request(owner, dir))
    writeFileSync(`${created.commonDir}/info/attributes`, "* text\n")
    expect(kinds(yield* refusalsOf(identifyWorktree(created)))).toEqual([
      [Sources.InfoAttributes, Reasons.Content],
    ])
  })

const refusesLaterSetting = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const created = yield* createWorktree(request(owner, dir))
    yield* git(owner, "config", "core.attributesFile", `${dir}/attributes`)
    expect(kinds(yield* refusalsOf(identifyWorktree(created)))).toEqual([
      [Sources.AttributesFile, Reasons.Configured],
    ])
  })

const ignoresWorkingTrees = (dir: string, owner: string) =>
  Effect.gen(function* () {
    const created = yield* createWorktree(request(owner, dir))
    writeFileSync(`${created.path}/.gitattributes`, "* filter=mark\n")
    writeFileSync(`${owner}/.gitattributes`, "* filter=mark\n")
    const entry = yield* identifyWorktree(created)
    expect(entry.path).toBe(created.path)
  })

describe("the startup check's attribute condition", () => {
  it.effect(
    "refuses a recorded revision that gained a .gitattributes with content",
    () => withRepo(refusesGainedAttributes),
    repositoryMillis,
  )
  it.effect(
    "refuses an info/attributes written after creation",
    () => withRepo(refusesLaterInfo),
    repositoryMillis,
  )
  it.effect(
    "refuses a core.attributesFile set after creation",
    () => withRepo(refusesLaterSetting),
    repositoryMillis,
  )
  it.effect(
    "does not read a working tree's uncommitted .gitattributes",
    () => withRepo(ignoresWorkingTrees),
    repositoryMillis,
  )
})
