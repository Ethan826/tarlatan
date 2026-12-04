// The snapshot's preflight against real disposable repositories (review
// finding B08, M14). Before anything is staged, a gitlink in the base
// tree, a nested repository and a FIFO, socket or other special file in
// the covered worktree are refused, and `read-tree`, `add` and
// `write-tree` never run. Ignored paths are not covered and so are not
// refused, unless the base revision tracks them.
import { describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { Revision } from "../../src/domain/ids.ts"
import {
  GitlinkInBase,
  NestedRepository,
} from "../../src/domain/snapshot-preflight.ts"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import { refusedBeforeStaging } from "./snapshot-preflight-fixtures.ts"

/**
 * Commits a gitlink at `sub` on the worktree's branch and returns the setting
 * with that commit as its base.
 */
const withBaseGitlink = (setting: Setting) =>
  Effect.gen(function* () {
    const top = setting.identity.path
    const commit = yield* git(top, "rev-parse", "HEAD")
    yield* git(
      top,
      "update-index",
      "--add",
      "--cacheinfo",
      `160000,${commit},sub`,
    )
    yield* git(
      top,
      "-c",
      "user.name=T",
      "-c",
      "user.email=t@example.invalid",
      "commit",
      "--quiet",
      "-m",
      "gitlink",
    )
    return {
      ...setting,
      base: Revision.make(yield* git(top, "rev-parse", "HEAD")),
    }
  })

describe("the preflight refuses before staging", () => {
  it.effect(
    "a gitlink in the base tree",
    inSupervisor((setting) =>
      Effect.flatMap(withBaseGitlink(setting), (based) =>
        refusedBeforeStaging(based, [new GitlinkInBase({ path: "sub" })]),
      ),
    ),
    repositoryMillis,
  )
  it.effect(
    "a nested repository",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        yield* git(
          setting.identity.path,
          "init",
          "--quiet",
          "-b",
          "main",
          "sub",
        )
        yield* refusedBeforeStaging(setting, [
          new NestedRepository({ path: "sub" }),
        ])
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "a directory holding a .git that is not a valid repository",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        mkdirSync(`${setting.identity.path}/odd`)
        mkdirSync(`${setting.identity.path}/odd/.git`)
        writeFileSync(`${setting.identity.path}/odd/file.txt`, "inside\n")
        yield* refusedBeforeStaging(setting, [
          new NestedRepository({ path: "odd" }),
        ])
      }),
    ),
    repositoryMillis,
  )
})
