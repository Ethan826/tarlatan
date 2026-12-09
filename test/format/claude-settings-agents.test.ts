// `.agents` in Claude's editing settings (dogfood-30 ruling 1): the
// sandbox denies writes to `<worktree>/.agents`, and the `Edit` rules deny
// `Edit(/<worktree>/**/.agents/**)`, a directory's contents at any depth,
// each in the list's order. The rule builder reads Domain's directory set,
// so every directory name gets the `/**` form and every other name the
// file form. Counterexamples: `.agents` added to one consumer only; a
// file-shaped rule without `/**`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import {
  protectedDirectoryNames,
  protectedNames,
} from "../../src/domain/protected-names.ts"
import { claudeEditingSettings } from "../../src/format/claude-settings.ts"
import { protectedRuleIn } from "../../src/format/claude-settings-rules.ts"
import { identity, Settings, worktree } from "./claude-settings-fixtures.ts"

const parsed = Effect.flatMap(
  Effect.fromResult(claudeEditingSettings(identity, [])),
  Schema.decodeUnknownEffect(Settings),
)

const topLevel = (name: string) => `${worktree}/${name}`

const directoryRule = (name: string) => `Edit(/${worktree}/**/${name}/**)`

const fileRule = (name: string) => `Edit(/${worktree}/**/${name})`

/** The items of `items` that `wanted` holds, in the order `items` has. */
const onlyOf = (items: ReadonlyArray<string>, wanted: Array<string>) =>
  items.filter((item) => wanted.includes(item))

describe("Claude's editing settings and .agents", () => {
  it.effect("denies sandbox writes to the top-level .agents", () =>
    Effect.gen(function* () {
      const { denyWrite } = (yield* parsed).sandbox.filesystem
      expect(denyWrite).toContain(topLevel(".agents"))
      const expected = protectedNames.map(topLevel)
      expect(onlyOf(denyWrite, expected)).toEqual(expected)
    }),
  )

  it.effect("denies Edit to .agents and its contents at any depth", () =>
    Effect.gen(function* () {
      const { deny } = (yield* parsed).permissions
      expect(deny).toContain(directoryRule(".agents"))
      expect(deny).not.toContain(fileRule(".agents"))
      const expected = protectedNames.map(protectedRuleIn(worktree))
      expect(onlyOf(deny, expected)).toEqual(expected)
    }),
  )

  it.effect("puts .agents right after .codex in both lists", () =>
    Effect.gen(function* () {
      const settings = yield* parsed
      const { denyWrite } = settings.sandbox.filesystem
      const { deny } = settings.permissions
      expect(denyWrite.indexOf(topLevel(".agents"))).toBe(
        denyWrite.indexOf(topLevel(".codex")) + 1,
      )
      expect(deny.indexOf(directoryRule(".agents"))).toBe(
        deny.indexOf(directoryRule(".codex")) + 1,
      )
    }),
  )
})

describe("protectedRuleIn", () => {
  it.each([...protectedDirectoryNames])(
    "gives the directory name %s the /** form",
    (name) => {
      expect(protectedRuleIn(worktree)(name)).toBe(directoryRule(name))
    },
  )

  it.each(
    protectedNames.filter((name) => !protectedDirectoryNames.includes(name)),
  )("gives the file name %s the file form", (name) => {
    expect(protectedRuleIn(worktree)(name)).toBe(fileRule(name))
  })
})
