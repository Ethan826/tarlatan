// The JSON of `implement`, `correct` and `session open` with their
// dogfood-24 flags (owner rulings 14 and 17; review finding F2): a flagless
// command encodes as it did before the flags existed, `{"_tag":"Implement"}`
// in `next --json`'s lines included, and that output still decodes; a flag
// given encodes as its plain value. Counterexample: a flag absent encoded
// as an option object, or an older line refused for a missing key.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, NextAllowed, NextLine } from "../../src/domain/next.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import {
  Correct,
  Implement,
  SessionCommand,
  SessionOpen,
} from "../../src/domain/session.ts"

const commandJson = Schema.toCodecJson(SessionCommand)

/** `command` as `next --json` prints it. */
const encoded = (command: typeof SessionCommand.Type) =>
  Schema.encodeUnknownResult(commandJson)(command)

/** `json` read back as a command. */
const decodedCommand = (json: unknown) =>
  Schema.decodeUnknownResult(commandJson)(json)

describe("the flags' commands as JSON", () => {
  it("encodes a flagless command as before the flags, and decodes it", () => {
    expect(encoded(new Implement())).toEqual(
      Result.succeed({ _tag: "Implement" }),
    )
    expect(encoded(new Correct())).toEqual(Result.succeed({ _tag: "Correct" }))
    expect(encoded(new SessionOpen())).toEqual(
      Result.succeed({ _tag: "SessionOpen" }),
    )
    expect(decodedCommand({ _tag: "Implement" })).toEqual(
      Result.succeed(new Implement()),
    )
    expect(decodedCommand({ _tag: "Correct" })).toEqual(
      Result.succeed(new Correct()),
    )
    expect(decodedCommand({ _tag: "SessionOpen" })).toEqual(
      Result.succeed(new SessionOpen()),
    )
  })

  it("encodes a flag given as its plain value", () => {
    const command = new Implement({
      client: Option.some(Clients.Claude),
      reason: Option.some("why"),
    })
    expect(encoded(command)).toEqual(
      Result.succeed({
        _tag: "Implement",
        client: Clients.Claude,
        reason: "why",
      }),
    )
    const open = new SessionOpen({
      reviewer: Option.some(Clients.Codex),
      betweenScope: Option.some(ReviewScopes.SinceLast),
    })
    expect(encoded(open)).toEqual(
      Result.succeed({
        _tag: "SessionOpen",
        reviewer: Clients.Codex,
        betweenScope: ReviewScopes.SinceLast,
      }),
    )
  })

  it("prints next's flagless implement line as before", () => {
    const line = new JudgedCommand({
      command: new Implement(),
      verdict: new NextAllowed(),
    })
    const lineJson = Schema.toCodecJson(NextLine)
    expect(Schema.encodeUnknownResult(lineJson)(line)).toEqual(
      Result.succeed({
        _tag: "JudgedCommand",
        command: { _tag: "Implement" },
        verdict: { _tag: "NextAllowed" },
      }),
    )
  })
})
