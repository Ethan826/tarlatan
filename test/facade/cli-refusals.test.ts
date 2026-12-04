// `parseArguments` refusals: an unknown command, a missing findings file, a
// misplaced `--attest`, a missing, repeated or valueless flag, a `close` with
// no or two kinds, and an identifier that is not a slug or a trailing argument.
// Split from cli.test.ts; its full header is in cli.test.ts.
import { describe, it } from "@effect/vitest"
import { config, refused } from "./cli-fixtures.ts"

describe("parseArguments", () => {
  it("refuses anything unknown", () => {
    refused(...config, "launch")
    refused(...config)
  })

  it(
    "refuses correct without its findings file and reject or review with " +
      "another's flags",
    () => {
      refused(...config, "correct", "--attest")
      refused(...config, "correct", "--findings")
      refused(...config, "reject", "--attest")
      refused(...config, "review", "--findings", "/f.md")
      refused(...config, "review", "--attest", "--attest")
    },
  )

  it(
    "refuses --attest on an abandoned or interrupted close, and more than " +
      "one kind",
    () => {
      refused(...config, "session", "close", "--abandoned", "--attest")
      refused(...config, "session", "close", "--interrupted", "--attest")
      refused(...config, "session", "close", "--finished", "--abandoned")
      refused(...config, "session", "close", "--attest")
    },
  )

  it("refuses a missing, repeated, unknown or valueless flag", () => {
    refused(...config, "session", "open", "--tranche", "t-1")
    refused(
      ...config,
      "session",
      "open",
      "--tranche",
      "t-1",
      "--tranche",
      "t-2",
      "--task",
      "/a",
    )
    refused(
      ...config,
      "session",
      "open",
      "--tranche",
      "t-1",
      "--task",
      "/a",
      "--base",
      "x",
    )
    refused(...config, "session", "open", "--tranche", "t-1", "--task")
    refused(...config, "implement", "--waive", "--waive")
    refused(...config, "step-ended", "op-1")
    refused(...config, "step-ended", "--grant", "g-1")
  })

  it("refuses close with neither or both kinds", () => {
    refused(...config, "session", "close")
    refused(...config, "session", "close", "--abandoned", "--interrupted")
  })

  it("refuses an identifier that is not a slug and a trailing argument", () => {
    refused(...config, "session", "open", "--tranche", "t 1", "--task", "/a")
    refused(...config, "step-ended", "op/1", "--grant", "g-1")
    refused(...config, "status", "extra")
    refused(...config, "worktree", "create", "now")
  })
})
