// A snapshot leaves the repository as it was: the worktree is kept, and staging
// uses a fresh index file in the state directory.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import type { GitInvocation } from "../../src/runtime/git-runners.ts"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import {
  commandOf,
  inSupervisor,
  recordingStart,
  snapshot,
  snapshotWith,
} from "./snapshot-setting.ts"

const indexFileOf = (call: GitInvocation) => call.env.GIT_INDEX_FILE

describe("the snapshot leaves the repository as it was", () => {
  it.effect(
    "keeps the worktree's index byte-identical and every ref and HEAD unmoved",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        const top = setting.identity.path
        writeFileSync(`${top}/a.txt`, "changed\n")
        writeFileSync(`${top}/new.txt`, "new\n")
        const indexBefore = readFileSync(`${setting.identity.gitDir}/index`)
        const refsBefore = yield* git(
          setting.identity.commonDir,
          "for-each-ref",
        )
        const headBefore = yield* git(top, "rev-parse", "HEAD")
        yield* snapshot(setting)
        expect(readFileSync(`${setting.identity.gitDir}/index`)).toEqual(
          indexBefore,
        )
        expect(yield* git(setting.identity.commonDir, "for-each-ref")).toBe(
          refsBefore,
        )
        expect(yield* git(top, "rev-parse", "HEAD")).toBe(headBefore)
        expect(yield* git(top, "status", "--porcelain")).toBe(
          "M a.txt\n?? new.txt",
        )
      }),
    ),
    repositoryMillis,
  )
  it.effect(
    "stages in a fresh index file inside the state directory and removes " +
      "it afterwards",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        const calls: Array<GitInvocation> = []
        yield* snapshotWith(recordingStart(calls))(setting)
        const indexFiles = [...new Set(calls.map(indexFileOf))]
        expect(indexFiles).toHaveLength(1)
        const indexFile = indexFiles[0] ?? ""
        expect(indexFile.startsWith(`${setting.state}/`)).toBe(true)
        expect(existsSync(indexFile)).toBe(false)
        expect(existsSync(indexFile.slice(0, indexFile.lastIndexOf("/")))).toBe(
          false,
        )
        expect(calls.map(commandOf)).toEqual([
          ["rev-parse", "--show-object-format"],
          ["ls-tree", "--full-tree"],
          ["ls-files", "-z"],
          ["read-tree", setting.base],
          ["add", "-A"],
          ["write-tree"],
          ["ls-tree", "--full-tree"],
        ])
      }),
    ),
    repositoryMillis,
  )
})
