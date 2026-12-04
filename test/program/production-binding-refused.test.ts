// The target binding through the production composition (batch review
// B04, and B09 for the ledger): a configuration that later names the same
// state directory with any of the recorded values changed is refused
// before any store, launch or git command, while `status` and `session
// close` stay reachable and act on the recorded target.
// Split from production-binding.test.ts; its full header is in
// production-binding.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync } from "node:fs"
import { git } from "../runtime/git-repo.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { recorded } from "./production-harness-ledger.ts"
import { withLayout, writeConfig } from "./production-harness-layout.ts"
import {
  type Change,
  otherTarget,
  otherSupervisorPath,
  otherSupervisorName,
  otherProject,
  otherPolicy,
  otherLedger,
  targetCommands,
} from "./production-binding-fixtures.ts"

const refusedAfterChange = (change: Change) => () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const copied = writeConfig(
        layout,
        yield* change(layout),
        `${layout.root}/copied.json`,
      )
      for (const words of targetCommands) {
        const run = yield* cli(layout, words, { config: copied })
        expect([words.join(" "), run.status, failureTag(run)]).toEqual([
          words.join(" "),
          1,
          "TargetMismatch",
        ])
      }
      expect([
        recorded(layout, "claude-launches"),
        recorded(layout, "codex-launches"),
      ]).toEqual(["ran\n", undefined])
      yield* succeeded(layout, ["status"], { config: copied })
      yield* succeeded(layout, ["session", "close", "--abandoned"], {
        config: copied,
      })
      expect(existsSync(`${layout.root}/ledger2/ledger.sqlite`)).toBe(false)
      expect(existsSync(`${layout.root}/elsewhere`)).toBe(false)
      expect(yield* git(layout.owner, "branch", "--list", "tarlatan/u")).toBe(
        "",
      )
    }),
  )

const otherTargetUntouched = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const copied = writeConfig(
        layout,
        yield* otherTarget(layout),
        `${layout.root}/copied.json`,
      )
      const run = yield* cli(layout, ["worktree", "create"], { config: copied })
      expect(failureTag(run)).toBe("TargetMismatch")
      const listing = yield* git(
        `${layout.root}/owner2`,
        "worktree",
        "list",
        "--porcelain",
      )
      expect(
        listing.split("\n").filter((line) => line.startsWith("worktree ")),
      ).toEqual([`worktree ${layout.root}/owner2`])
      expect(
        yield* git(`${layout.root}/owner2`, "branch", "--list", "tarlatan/*"),
      ).toBe("")
    }),
  )

describe("the target binding in production", () => {
  it.effect(
    "a copied config with another owner's checkout is refused",
    refusedAfterChange(otherTarget),
    endToEndMillis,
  )
  it.effect(
    "a copied config with another supervisor path is refused",
    refusedAfterChange(otherSupervisorPath),
    endToEndMillis,
  )
  it.effect(
    "a copied config with another branch name is refused",
    refusedAfterChange(otherSupervisorName),
    endToEndMillis,
  )
  it.effect(
    "a copied config with another project id is refused",
    refusedAfterChange(otherProject),
    endToEndMillis,
  )
  it.effect(
    "a copied config with another attribute policy is refused",
    refusedAfterChange(otherPolicy),
    endToEndMillis,
  )
  it.effect(
    "a copied config with another ledger is refused, and that ledger is " +
      "never opened",
    refusedAfterChange(otherLedger),
    endToEndMillis,
  )
  it.effect(
    "the other owner's repository is left alone",
    otherTargetUntouched,
    endToEndMillis,
  )
})
