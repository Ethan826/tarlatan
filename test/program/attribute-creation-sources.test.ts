// Creation refuses attribute sources before `git worktree add` (plan
// B11c, option A, owner rulings 2 to 4 of 2026-11-19). Where a marker
// filter is planted, the refused creation must not write the marker, and a
// control that runs `git worktree add` through the same clean runner
// without the check must write it, which shows the hazard is real under
// the clean environment. Passing cases create the worktree and pass the
// startup check.
// Split from attribute-creation.test.ts; its full header is in
// attribute-creation.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import {
  AttributeRefusalReasons as Reasons,
  AttributeSources as Sources,
} from "../../src/domain/attributes.ts"
import { git, repositoryMillis, withRepo } from "../runtime/git-repo.ts"
import {
  createWorktree,
  identifyWorktree,
  request,
} from "./git-hazard-fixtures.ts"
import {
  commitAttributes,
  kinds,
  leftNothing,
  markerDeclaration,
  plantMarkerFilter,
  written,
} from "./attribute-fixtures.ts"
import {
  type Plant,
  refusedCreation,
  addWithoutCheck,
} from "./attribute-creation-fixtures.ts"

const plantInfo: Plant = (dir, owner) =>
  Effect.tap(plantMarkerFilter(dir, owner), () =>
    Effect.sync(() => {
      writeFileSync(`${owner}/.git/info/attributes`, markerDeclaration)
    }),
  )

const plantSetting: Plant = (dir, owner) =>
  Effect.tap(plantMarkerFilter(dir, owner), () => {
    writeFileSync(`${dir}/attributes`, markerDeclaration)
    return git(owner, "config", "core.attributesFile", `${dir}/attributes`)
  })

/**
 * The control: with the source planted, `worktree add` without the check writes
 * the marker.
 */
const controlWrites = (plant: Plant) => () =>
  withRepo((dir, owner) =>
    Effect.gen(function* () {
      const marker = yield* plant(dir, owner)
      yield* addWithoutCheck(dir, owner)
      expect(written(marker)).toBe(true)
    }),
  )

/**
 * With the source planted, creation is refused with `expected` and the marker
 * is not written.
 */
const refusedUnwritten =
  (plant: Plant, expected: ReadonlyArray<readonly [string, string]>) => () =>
    withRepo((dir, owner) =>
      Effect.gen(function* () {
        const marker = yield* plant(dir, owner)
        expect(kinds(yield* refusedCreation(dir, owner))).toEqual(expected)
        expect(written(marker)).toBe(false)
        yield* leftNothing(dir, owner)
      }),
    )

describe(
  "a filter in info/attributes or a " + "repository core.attributesFile",
  () => {
    it.effect(
      "control: worktree add without the check runs the info/attributes filter",
      controlWrites(plantInfo),
      repositoryMillis,
    )
    it.effect(
      "info/attributes is refused before worktree add, and the marker is not " +
        "written",
      refusedUnwritten(plantInfo, [[Sources.InfoAttributes, Reasons.Content]]),
      repositoryMillis,
    )
    it.effect(
      "control: worktree add without the check runs the core.attributesFile " +
        "filter",
      controlWrites(plantSetting),
      repositoryMillis,
    )
    it.effect(
      "core.attributesFile is refused before worktree add, and the marker is " +
        "not written",
      refusedUnwritten(plantSetting, [
        [Sources.AttributesFile, Reasons.Configured],
      ]),
      repositoryMillis,
    )
  },
)

/** After `plant`, creation succeeds and the startup check passes. */
const createsAndIdentifies = (plant: Plant) => () =>
  withRepo((dir, owner) =>
    Effect.gen(function* () {
      yield* plant(dir, owner)
      const created = yield* createWorktree(request(owner, dir))
      const entry = yield* identifyWorktree(created)
      expect(entry.path).toBe(created.path)
    }),
  )

const commentsWithCrlf: Plant = (_dir, owner) =>
  Effect.as(
    commitAttributes(
      owner,
      ".gitattributes",
      "# one\r\n\r\n \t\r\n#* filter=x\r\n",
    ),
    "",
  )

const emptyInfo: Plant = (_dir, owner) =>
  Effect.sync(() => {
    writeFileSync(`${owner}/.git/info/attributes`, "")
    return ""
  })

describe("passing cases create the worktree and pass the startup check", () => {
  it.effect(
    "no attribute source",
    createsAndIdentifies(() => Effect.succeed("")),
    repositoryMillis,
  )
  it.effect(
    "a .gitattributes of comments and blank lines, with CRLF endings",
    createsAndIdentifies(commentsWithCrlf),
    repositoryMillis,
  )
  it.effect(
    "an empty info/attributes",
    createsAndIdentifies(emptyInfo),
    repositoryMillis,
  )
})
