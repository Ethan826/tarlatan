// The CLI's `back-up <target> [--keep-count] --note <reason> --attest`
// (dogfood-8c owner ruling 3): parsing only. The first word is the target:
// `open` always means the open, any other word an operation id, decoded;
// a missing target, one that is not a slug, and a first word starting
// with `--` are usage errors. Then, in any order, the required non-blank
// note, `--keep-count` and `--attest`, whose absence is a usage error.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  parseArguments,
  RunBackUp,
  usage,
} from "../../src/facade/cli-arguments.ts"
import { UsageError } from "../../src/facade/cli-flags.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  BackUpToAttempt,
  BackUpToOpen,
} from "../../src/domain/session-commands.ts"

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

describe("back-up", () => {
  it(
    "parses open as the open, with the note as given and the switches in " +
      "any order",
    () => {
      expect(
        parsed(
          "back-up",
          "open",
          "--note",
          " Start over.\nAgain. ",
          "--attest",
        ),
      ).toEqual(
        Result.succeed(
          new RunBackUp({
            target: new BackUpToOpen(),
            keepCount: false,
            note: " Start over.\nAgain. ",
            attest: true,
          }),
        ),
      )
      expect(
        parsed("back-up", "open", "--attest", "--keep-count", "--note", "x"),
      ).toEqual(
        Result.succeed(
          new RunBackUp({
            target: new BackUpToOpen(),
            keepCount: true,
            note: "x",
            attest: true,
          }),
        ),
      )
    },
  )

  it("parses any other first word as an operation id", () => {
    expect(
      parsed("back-up", "op-7", "--keep-count", "--note", "x", "--attest"),
    ).toEqual(
      Result.succeed(
        new RunBackUp({
          target: new BackUpToAttempt({ opId: OpId.make("op-7") }),
          keepCount: true,
          note: "x",
          attest: true,
        }),
      ),
    )
  })

  it("is a usage error without --attest", () => {
    expect(usageMessage("back-up", "open", "--note", "x")).toEqual(
      Option.some("back-up needs --attest"),
    )
  })

  it("is a usage error without a target, or with --, a flag, first", () => {
    expect(usageMessage("back-up")).toEqual(
      Option.some("back-up needs a target: open or an operation id"),
    )
    expect(usageMessage("back-up", "--note", "x", "--attest")).toEqual(
      Option.some("back-up needs a target: open or an operation id"),
    )
    expect(
      usageMessage("back-up", "--", "open", "--note", "x", "--attest"),
    ).toEqual(Option.some("back-up needs a target: open or an operation id"))
    expect(
      usageMessage(
        "back-up",
        "--keep-count",
        "open",
        "--note",
        "x",
        "--attest",
      ),
    ).toEqual(Option.some("back-up needs a target: open or an operation id"))
  })

  it("is a usage error with a target that is not a slug", () => {
    expect(
      Option.isSome(usageMessage("back-up", "op/1", "--note", "x", "--attest")),
    ).toBe(true)
    expect(
      Option.isSome(usageMessage("back-up", "", "--note", "x", "--attest")),
    ).toBe(true)
  })

  it("is a usage error without a note, or with an empty or blank one", () => {
    expect(usageMessage("back-up", "open", "--attest")).toEqual(
      Option.some("--note is required"),
    )
    expect(
      usageMessage("back-up", "open", "--note", " \n\t", "--attest"),
    ).toEqual(Option.some("--note must not be empty"))
  })

  it("refuses other arguments, a second target and a repeated flag", () => {
    expect(
      Option.isSome(
        usageMessage("back-up", "open", "--note", "x", "--attest", "--waive"),
      ),
    ).toBe(true)
    expect(
      Option.isSome(
        usageMessage("back-up", "open", "op-1", "--note", "x", "--attest"),
      ),
    ).toBe(true)
    expect(
      Option.isSome(
        usageMessage(
          "back-up",
          "open",
          "--note",
          "x",
          "--attest",
          "--keep-count",
          "--keep-count",
        ),
      ),
    ).toBe(true)
  })

  it(
    "is named in the usage text, beside retry and the owner's rule for a " +
      "launch that does not return",
    () => {
      expect(usage).toContain(
        "back-up open|<opId> [--keep-count] --note <reason> --attest",
      )
      expect(usage).toContain("retry --note <reason> --attest")
      expect(usage).toMatch(grantHint)
    },
  )
})
