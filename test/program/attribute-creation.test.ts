// Creation refuses attribute sources before `git worktree add` (plan
// B11c, option A, owner rulings 2 to 4 of 2026-11-19). Each case plants a
// source in a disposable owner repository and creates through the
// production entry points. Where a marker filter is planted, the refused
// creation must not write the marker, and a control that runs `git
// worktree add` through the same clean runner without the check must
// write it, which shows the hazard is real under the clean environment.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import {
  AttributeRefusalReasons as Reasons,
  AttributeSources as Sources,
} from "../../src/domain/attributes.ts"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import { commitAttributes, kinds, leftNothing } from "./attribute-fixtures.ts"
import { type Plant, refusedCreation } from "./attribute-creation-fixtures.ts"

/**
 * Commits `content` as `.gitattributes`, after `prepare`, and expects one
 * content refusal per line given.
 */
const refusesLines =
  (
    content: string,
    lines: ReadonlyArray<readonly [number, string]>,
    prepare: Plant = () => Effect.succeed(""),
  ) =>
  () =>
    withRepo((dir, owner) =>
      Effect.gen(function* () {
        yield* prepare(dir, owner)
        yield* commitAttributes(owner, ".gitattributes", content)
        const refusals = yield* refusedCreation(dir, owner)
        expect(kinds(refusals)).toEqual(
          lines.map(() => [Sources.Tree, Reasons.Content]),
        )
        expect(refusals.map((each) => [each.line, each.detail])).toEqual(
          lines.map(([line, detail]) => [Option.some(line), detail]),
        )
        yield* leftNothing(dir, owner)
      }),
    )

const autocrlf: Plant = (_dir, owner) =>
  Effect.as(git(owner, "config", "core.autocrlf", "true"), "")

describe("the review's counterexamples are refused at creation", () => {
  it.effect(
    "C3: a declaration that matches no tracked path",
    refusesLines("future/*.bin filter=mark\n", [
      [1, "future/*.bin filter=mark"],
    ]),
    repositoryMillis,
  )
  it.effect(
    "C4: a declaration that cancels itself",
    refusesLines("a.txt text\na.txt !text\n", [
      [1, "a.txt text"],
      [2, "a.txt !text"],
    ]),
    repositoryMillis,
  )
  it.effect(
    "C2: an explicit unset, * -text, under core.autocrlf=true",
    refusesLines("* -text\n", [[1, "* -text"]], autocrlf),
    repositoryMillis,
  )
})

const refusesNested = (dir: string, owner: string) =>
  Effect.gen(function* () {
    mkdirSync(`${owner}/sub`)
    yield* commitAttributes(owner, "sub/.gitattributes", "# fine\n*.c ident\n")
    const refusals = yield* refusedCreation(dir, owner)
    expect(
      refusals.map((each) => [
        each.source,
        each.reason,
        each.path,
        each.line,
        each.detail,
      ]),
    ).toEqual([
      [
        Sources.Tree,
        Reasons.Content,
        Option.some("sub/.gitattributes"),
        Option.some(2),
        "*.c ident",
      ],
    ])
    yield* leftNothing(dir, owner)
  })

const refusesSymlink = (dir: string, owner: string) =>
  Effect.gen(function* () {
    writeFileSync(`${owner}/empty`, "")
    symlinkSync("empty", `${owner}/.gitattributes`)
    yield* git(owner, "add", "empty", ".gitattributes")
    yield* git(owner, "commit", "--quiet", "-m", "link")
    expect(kinds(yield* refusedCreation(dir, owner))).toEqual([
      [Sources.Tree, Reasons.NotRegular],
    ])
    yield* leftNothing(dir, owner)
  })

describe("other refused trees", () => {
  it.effect(
    "a nested .gitattributes with content",
    () => withRepo(refusesNested),
    repositoryMillis,
  )
  it.effect(
    "a .gitattributes that is a symbolic link",
    () => withRepo(refusesSymlink),
    repositoryMillis,
  )
})
