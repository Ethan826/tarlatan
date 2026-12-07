// The outward tools denied in every Claude profile (owner, 2026-12-06;
// dogfood-23 owner ruling 9): the editing profile, the profile with test
// commands that extends it, and the review profile each deny every tool
// slice 0 found by its bare name, and allow none of them.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
import { claudeEditingSettings } from "../../src/format/claude-settings.ts"
import * as reviewSettings from "../../src/format/claude-review-settings.ts"
import { claudeTestSettings } from "../../src/format/claude-test-settings.ts"
import { outwardToolNames } from "./claude-outward-fixtures.ts"
import {
  identity as testIdentity,
  tests,
} from "./claude-test-settings-fixtures.ts"
import { identity } from "./claude-settings-fixtures.ts"

/** The permission lists of a rendered settings file. */
const Permissions = Schema.fromJsonString(
  Schema.Struct({
    permissions: Schema.Struct({
      allow: Schema.Array(Schema.String),
      deny: Schema.Array(Schema.String),
    }),
  }),
)

/** No permission at all, for a file that did not render. */
const noPermissions: {
  readonly allow: ReadonlyArray<string>
  readonly deny: ReadonlyArray<string>
} = { allow: [], deny: [] }

/** A rendered settings file's permissions; empty lists when it failed. */
const permissionsOf = (rendered: Result.Result<string, unknown>) =>
  Option.getOrElse(
    Option.map(
      Option.flatMap(
        Result.getSuccess(rendered),
        Schema.decodeUnknownOption(Permissions),
      ),
      (settings) => settings.permissions,
    ),
    () => noPermissions,
  )

/** Whether every outward tool is denied by name and none allowed. */
const deniesEveryOutwardTool = (rendered: Result.Result<string, unknown>) => {
  const { allow, deny } = permissionsOf(rendered)
  return (
    Arr.every(outwardToolNames, (tool) => deny.includes(tool)) &&
    !Arr.some(outwardToolNames, (tool) => allow.includes(tool))
  )
}

describe("the outward tools in every profile", () => {
  it("are denied in the editing profile", () => {
    expect(deniesEveryOutwardTool(claudeEditingSettings(identity, []))).toBe(
      true,
    )
  })

  it("are denied in the profile with test commands", () => {
    expect(
      deniesEveryOutwardTool(claudeTestSettings(testIdentity, [], tests)),
    ).toBe(true)
  })

  it("are denied in the review profile", () => {
    const review = reviewSettings.claudeReviewSettings(identity)
    expect(deniesEveryOutwardTool(review)).toBe(true)
  })
})
