// The `back-up` command status writes after a usage-limit cutoff
// (dogfood-13 owner ruling 4), spelled as the facade's parser reads it:
// the open by its word, an attempt by its operation id.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import { parseArguments, RunBackUp } from "../../src/facade/cli-arguments.ts"
import {
  backUpCommand,
  rateLimitedReport,
} from "../../src/format/back-up-command.ts"
import { toAttempt, toOpen } from "../features/line-fixtures.ts"
import { opId } from "../features/session-fixtures.ts"

describe("backUpCommand", () => {
  it("names the open by its word and an attempt by its operation id", () => {
    expect(backUpCommand(toOpen)).toBe("back-up open --note <reason> --attest")
    expect(backUpCommand(toAttempt(4))).toBe(
      "back-up op-4 --note <reason> --attest",
    )
  })

  it.each([toOpen, toAttempt(4)])(
    "writes a command the parser reads back to the same target: %o",
    (target) => {
      const words = backUpCommand(target).split(" ")
      const command = Result.map(
        parseArguments(["--config", "/etc/tarlatan.json", ...words]),
        (parsed) => parsed.command,
      )
      expect(command).toEqual(
        Result.succeed(
          new RunBackUp({
            target,
            keepCount: false,
            note: "<reason>",
            attest: true,
          }),
        ),
      )
    },
  )
})

describe("rateLimitedReport", () => {
  it(
    "keeps the attempt's operation, role and windows, and spells its target " +
      "as the command",
    () => {
      const attempt = {
        opId: opId(2),
        role: Roles.Reviewer,
        windows: [Windows.FiveHour],
        target: toAttempt(1),
      }
      expect(rateLimitedReport(attempt)).toEqual({
        opId: opId(2),
        role: Roles.Reviewer,
        windows: [Windows.FiveHour],
        backUp: "back-up op-1 --note <reason> --attest",
      })
    },
  )
})
