// Restore pre-check 1 refuses, touching nothing, when an ignore source differs
// from the target: `.gitignore`, `info/exclude` or `core.excludesFile`.
// Split from restore.test.ts; its full header is in restore-exact.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { excludePath } from "../../src/runtime/snapshot-refs.ts"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import {
  ignoreRules,
  targetNow,
  inSetting,
  refusedTouchingNothing,
  put,
} from "./restore-fixtures.ts"

describe("pre-check 1, the ignore sources, refuses touching nothing", () => {
  it.effect(
    "a .gitignore that differs from the target's",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        put(setting, ".gitignore", `${ignoreRules}b\n`)
        const refusal = yield* refusedTouchingNothing(setting, target, [
          ".gitignore",
        ])
        expect(refusal.why).toContain(".gitignore differs")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a changed .git/info/exclude",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        const path = excludePath(setting.identity.commonDir)
        const before = existsSync(path) ? readFileSync(path, "utf8") : ""
        writeFileSync(path, `${before}*.tmp\n`)
        const refusal = yield* refusedTouchingNothing(setting, target, [
          ".git/info/exclude",
        ])
        expect(refusal.why).toContain("info/exclude")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a .gitignore that is itself ignored",
    inSetting((setting) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        put(setting, "build/.gitignore", "*.tmp\n")
        const refusal = yield* refusedTouchingNothing(setting, target, [
          "build/.gitignore",
        ])
        expect(refusal.why).toContain("itself ignored")
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "core.excludesFile set in the repository's config",
    inSetting((setting, dir) =>
      Effect.gen(function* () {
        const target = yield* targetNow(setting)
        writeFileSync(`${dir}/excludes`, "*.tmp\n")
        yield* git(
          `${dir}/owner`,
          "config",
          "core.excludesFile",
          `${dir}/excludes`,
        )
        const refusal = yield* refusedTouchingNothing(setting, target, [
          "core.excludesFile",
        ])
        expect(refusal.why).toContain("core.excludesFile")
      }),
    ),
    repositoryMillis,
  )
})
