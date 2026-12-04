// Restore pre-check 2 refuses, touching nothing, an ignored file that collides
// with the target, also in another letter case under `core.ignorecase`.
// Split from restore.test.ts; its full header is in restore-exact.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import { type Setting } from "./snapshot-setting.ts"
import {
  ignoreRules,
  top,
  targetNow,
  inSetting,
  refusedTouchingNothing,
  put,
} from "./restore-fixtures.ts"

/**
 * With `core.ignorecase=true`, the target holds a file `targetName`; the
 * worktree then holds an ignored `<ignoredDir>/keep.log` instead, a name
 * Unicode case folding equates with `targetName` and lowercasing does not.
 * Pre-check 2 refuses, touching nothing, and the ignored file stays.
 */
const foldedCollisionRefused =
  (targetName: string, ignoredDir: string) => (setting: Setting, dir: string) =>
    Effect.gen(function* () {
      yield* git(`${dir}/owner`, "config", "core.ignorecase", "true")
      put(setting, targetName, "file\n")
      const target = yield* targetNow(setting)
      rmSync(`${top(setting)}/${targetName}`, { recursive: true, force: true })
      put(setting, `${ignoredDir}/keep.log`, "ignored\n")
      const refusal = yield* refusedTouchingNothing(setting, target, [
        `${ignoredDir}/keep.log`,
      ])
      expect(refusal.why).toContain("collides")
      expect(
        readFileSync(`${top(setting)}/${ignoredDir}/keep.log`, "utf8"),
      ).toBe("ignored\n")
    })

describe(
  "pre-check 2, an ignored file colliding with the target, refuses " +
    "touching nothing",
  () => {
    it.effect(
      "an ignored file inside a directory the target has as a file",
      inSetting((setting) =>
        Effect.gen(function* () {
          put(setting, "e", "file\n")
          const target = yield* targetNow(setting)
          rmSync(`${top(setting)}/e`, { recursive: true, force: true })
          put(setting, "e/k.log", "ignored\n")
          const refusal = yield* refusedTouchingNothing(setting, target, [
            "e/k.log",
          ])
          expect(refusal.why).toContain("collides")
        }),
      ),
      repositoryMillis,
    )
    it.effect(
      "an ignored file whose own path the target has",
      inSetting(
        (setting) =>
          Effect.gen(function* () {
            const target = yield* targetNow(setting)
            yield* git(top(setting), "rm", "--cached", "--quiet", "k.log")
            yield* refusedTouchingNothing(setting, target, ["k.log"])
          }),
        (owner) =>
          Effect.gen(function* () {
            writeFileSync(`${owner}/k.log`, "tracked though ignored\n")
            yield* git(owner, "add", "-f", "k.log")
          }),
      ),
      repositoryMillis,
    )
    it.effect(
      "an ignored file e where the target has e/z",
      inSetting(
        (setting) =>
          Effect.gen(function* () {
            const target = yield* targetNow(setting)
            rmSync(`${top(setting)}/e`, { recursive: true, force: true })
            put(setting, "e", "now a file\n")
            yield* refusedTouchingNothing(setting, target, ["e"])
          }),
        (owner) =>
          Effect.gen(function* () {
            writeFileSync(`${owner}/.gitignore`, `${ignoreRules}e\n`)
            mkdirSync(`${owner}/e`)
            writeFileSync(`${owner}/e/z`, "z\n")
            yield* git(owner, "add", "-f", "e/z")
          }),
      ),
      repositoryMillis,
    )
  },
)

describe(
  "pre-check 2 under core.ignorecase=true compares paths ignoring case " +
    "(owner ruling R2)",
  () => {
    it.effect(
      "an ignored E/keep.log where the target has a file e",
      inSetting((setting, dir) =>
        Effect.gen(function* () {
          yield* git(`${dir}/owner`, "config", "core.ignorecase", "true")
          put(setting, "e", "file\n")
          const target = yield* targetNow(setting)
          rmSync(`${top(setting)}/e`, { recursive: true, force: true })
          put(setting, "E/keep.log", "ignored\n")
          const refusal = yield* refusedTouchingNothing(setting, target, [
            "E/keep.log",
          ])
          expect(refusal.why).toContain("collides")
          expect(readFileSync(`${top(setting)}/E/keep.log`, "utf8")).toBe(
            "ignored\n",
          )
        }),
      ),
      repositoryMillis,
    )
    it.effect(
      "an ignored ς/keep.log where the target has a file σ, which " +
        "lowercasing keeps apart (review 3 F2)",
      inSetting(foldedCollisionRefused("σ", "ς")),
      repositoryMillis,
    )
    it.effect(
      "an ignored ß/keep.log where the target has a file ss, which " +
        "lowercasing keeps apart (review 3 F2)",
      inSetting(foldedCollisionRefused("ss", "ß")),
      repositoryMillis,
    )
  },
)
