// Restore pre-checks compare paths in Unicode canonical composition: a
// decomposed name collides with its composed form, and ambiguous paths refuse.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync, rmSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import { type RestoreTarget } from "../../src/program/restore-site.ts"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import { type Setting } from "./snapshot-setting.ts"
import {
  top,
  targetNow,
  inSetting,
  refusedTouchingNothing,
  put,
} from "./restore-fixtures.ts"

/** `é` composed: U+00E9. */
const composedE = "é"

/** `é` decomposed: `e` and U+0301 COMBINING ACUTE ACCENT. */
const decomposedE = "é"

/**
 * A target built with git's plumbing that holds a `.gitignore` in a
 * decomposed `é` directory and another in a composed `é` directory, two
 * distinct paths with one NFC key, which no normalization-insensitive
 * volume can hold at once. `core.precomposeunicode=false` keeps git from
 * composing the decomposed spelling in its arguments.
 */
const ambiguousTargetRefused = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    yield* git(`${dir}/owner`, "config", "core.precomposeunicode", "false")
    const current = yield* targetNow(setting)
    const rules = yield* git(
      top(setting),
      "rev-parse",
      `${setting.base}:.gitignore`,
    )
    yield* git(top(setting), "read-tree", current.tree)
    yield* git(
      top(setting),
      "update-index",
      "--add",
      "--cacheinfo",
      `100644,${rules},${decomposedE}/.gitignore`,
    )
    yield* git(
      top(setting),
      "update-index",
      "--add",
      "--cacheinfo",
      `100644,${rules},${composedE}/.gitignore`,
    )
    const tree = Revision.make(yield* git(top(setting), "write-tree"))
    yield* git(top(setting), "read-tree", "HEAD")
    const target = {
      tree,
      excludeDigest: current.excludeDigest,
    } satisfies RestoreTarget
    const refusal = yield* refusedTouchingNothing(setting, target, [
      `${decomposedE}/.gitignore`,
      `${composedE}/.gitignore`,
    ])
    expect(refusal.why).toContain("same path")
  })

describe(
  "pre-check 2 compares paths in Unicode canonical composition (owner " +
    "ruling R2)",
  () => {
    // `core.precomposeunicode=false` makes git list each name as the file
    // system returns it on macOS too, so the refusal names the decomposed
    // spelling whatever the volume.
    it.effect(
      "an ignored keep.log in a decomposed é directory where the target " +
        "has a composed é file, with core.ignorecase=true",
      inSetting((setting, dir) =>
        Effect.gen(function* () {
          yield* git(`${dir}/owner`, "config", "core.ignorecase", "true")
          yield* git(
            `${dir}/owner`,
            "config",
            "core.precomposeunicode",
            "false",
          )
          put(setting, composedE, "file\n")
          const target = yield* targetNow(setting)
          rmSync(`${top(setting)}/${composedE}`, {
            recursive: true,
            force: true,
          })
          put(setting, `${decomposedE}/keep.log`, "ignored\n")
          const refusal = yield* refusedTouchingNothing(setting, target, [
            `${decomposedE}/keep.log`,
          ])
          expect(refusal.why).toContain("collides")
          expect(
            readFileSync(`${top(setting)}/${decomposedE}/keep.log`, "utf8"),
          ).toBe("ignored\n")
        }),
      ),
      repositoryMillis,
    )
  },
)

describe(
  "pre-check 1 refuses an ambiguous group of .gitignore paths, touching " +
    "nothing (review 3 F1)",
  () => {
    it.effect(
      "a target holding a .gitignore in a decomposed é directory and " +
        "another in a composed é directory",
      inSetting(ambiguousTargetRefused),
      repositoryMillis,
    )
  },
)
