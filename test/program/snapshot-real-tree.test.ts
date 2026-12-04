// The snapshot against real disposable repositories (plan A2, "Snapshot
// identity and raw checks"). A supervisor worktree is added from the
// owner's repository and its identity recorded, as at creation; the
// snapshot then stages it in a temporary index in a state directory and
// checks every entry of the staged tree against the bytes on disk.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { git, repositoryMillis } from "../runtime/git-repo.ts"
import { inSupervisor, snapshot } from "./snapshot-setting.ts"
import { listing } from "./snapshot-real-fixtures.ts"

describe("the snapshot of an unchanged worktree", () => {
  it.effect(
    "is the base revision's tree",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        const tree = yield* snapshot(setting)
        expect(tree).toBe(
          yield* git(
            setting.identity.path,
            "rev-parse",
            `${setting.base}^{tree}`,
          ),
        )
      }),
    ),
    repositoryMillis,
  )
})

describe("the snapshot covers tracked and untracked files", () => {
  it.effect(
    "stages a modified file and an untracked one with git's blob ids",
    inSupervisor((setting) =>
      Effect.gen(function* () {
        const top = setting.identity.path
        writeFileSync(`${top}/a.txt`, "changed\n")
        writeFileSync(`${top}/new.txt`, "new\n")
        const tree = yield* snapshot(setting)
        const changed = yield* git(top, "hash-object", "--no-filters", "a.txt")
        const added = yield* git(top, "hash-object", "--no-filters", "new.txt")
        const lines = (yield* listing(setting, tree)).split("\n")
        expect(lines).toContain(`100644 blob ${changed}\ta.txt`)
        expect(lines).toContain(`100644 blob ${added}\tnew.txt`)
      }),
    ),
    repositoryMillis,
  )
})
