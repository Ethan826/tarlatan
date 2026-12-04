// The CLI's `retry --note <reason> --attest` (dogfood-8b owner ruling 7):
// parsing only. The note is required, kept as given, and refused when
// empty or blank; a missing `--attest` is a usage error.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  parseArguments,
  RunRetry,
  usage,
} from "../../src/facade/cli-arguments.ts"
import { UsageError } from "../../src/facade/cli-flags.ts"

const grantHint = new RegExp(
  /status, step-ended <opId> --grant <grantId>,/.source +
    / then session close --interrupted/.source,
)

const config = ["--config", "/etc/tarlatan.json"]

const parsed = (...words: ReadonlyArray<string>) =>
  Result.map(
    parseArguments([...config, ...words]),
    (invocation) => invocation.command,
  )

/** The usage error's message for `words`, or none when they parse. */
const usageMessage = (...words: ReadonlyArray<string>) =>
  Result.match(parseArguments([...config, ...words]), {
    onFailure: (error: UsageError) => Option.some(error.message),
    onSuccess: () => Option.none(),
  })

describe("retry", () => {
  it("parses the note as given and the attestation, in either order", () => {
    expect(parsed("retry", "--note", " Stalled.\nAgain. ", "--attest")).toEqual(
      Result.succeed(
        new RunRetry({ note: " Stalled.\nAgain. ", attest: true }),
      ),
    )
    expect(parsed("retry", "--attest", "--note", "x")).toEqual(
      Result.succeed(new RunRetry({ note: "x", attest: true })),
    )
  })

  it("is a usage error without --attest", () => {
    expect(usageMessage("retry", "--note", "x")).toEqual(
      Option.some("retry needs --attest"),
    )
  })

  it("is a usage error without a note, or with an empty or blank one", () => {
    expect(usageMessage("retry", "--attest")).toEqual(
      Option.some("--note is required"),
    )
    expect(usageMessage("retry", "--note", "", "--attest")).toEqual(
      Option.some("--note must not be empty"),
    )
    expect(usageMessage("retry", "--note", " \n\t", "--attest")).toEqual(
      Option.some("--note must not be empty"),
    )
  })

  it("refuses other arguments and a repeated flag", () => {
    expect(
      Option.isSome(
        usageMessage("retry", "--note", "x", "--attest", "--waive"),
      ),
    ).toBe(true)
    expect(
      Option.isSome(
        usageMessage("retry", "--note", "x", "--attest", "--attest"),
      ),
    ).toBe(true)
    expect(
      Option.isSome(usageMessage("retry", "op-1", "--note", "x", "--attest")),
    ).toBe(true)
  })

  it(
    "is named in the usage text, beside the owner's rule for a launch that " +
      "does not return",
    () => {
      expect(usage).toContain("retry --note <reason> --attest")
      expect(usage).toMatch(grantHint)
    },
  )
})
