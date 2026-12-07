// `review`'s flags and `close --finished --without-gate` at the CLI
// (dogfood-23 owner rulings 4 and 7): `review --client claude --scope
// since-last --reason x` parses, the legacy invocation too; an unknown
// client or scope, a repeated flag, an empty reason, a reason with a line
// break and `--client` followed by `--attest` are usage errors, and so are
// `--without-gate` with no note, an empty or a blank one, a close flag
// word as the note (correction finding F5), and with `--abandoned`. A
// close with no waiver keeps its legacy note, a flag word included
// (correction 2, finding F3).
// Through `main` each refused form exits 2 with stdout
// empty, before any configuration is read (the one named does not exist).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Console, Effect, Option, Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { CloseKinds, Review } from "../../src/domain/session.ts"
import {
  CloseSession,
  FinishSession,
  parseArguments,
  RunReview,
} from "../../src/facade/cli-arguments.ts"
import { main } from "../../src/facade/cli.ts"
import { capturing } from "../program/production-harness-run.ts"

const config = ["--config", "/nonexistent/tarlatan.json"]

const parsed = (...words: ReadonlyArray<string>) =>
  Result.map(parseArguments([...config, ...words]), (run) => run.command)

/** `main` over `words` with a captured console: status and stdout. */
const mainRun = (words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const status = yield* Effect.provideService(
      main([...config, ...words], {}),
      Console.Console,
      capturing(out, err),
    )
    return { status, out }
  })

/** Every malformed form these tests refuse. */
const toClaude = ["--client", Clients.Claude]
const finishedWithout = ["session", "close", "--finished", "--attest"]

/**
 * A close flag word where the waiver's note goes, which would otherwise
 * be taken as the note (correction finding F5): a missing note.
 */
const closeFlagAsNote: ReadonlyArray<ReadonlyArray<string>> = [
  ["session", "close", "--finished", "--without-gate", "--note", "--attest"],
  [...finishedWithout, "--note", "--without-gate"],
  [...finishedWithout, "--without-gate", "--note", "--finished"],
  [...finishedWithout, "--without-gate", "--note", "--note"],
]
const refusedForms: ReadonlyArray<ReadonlyArray<string>> = [
  ["review", "--client", "gpt", "--reason", "x"],
  ["review", "--scope", "partial", "--reason", "x"],
  ["review", ...toClaude, ...toClaude, "--reason", "x"],
  ["review", ...toClaude, "--reason", ""],
  ["review", ...toClaude, "--reason", "two\nlines"],
  ["review", "--client", "--attest"],
  [...finishedWithout, "--without-gate"],
  [...finishedWithout, "--without-gate", "--note", ""],
  [...finishedWithout, "--without-gate", "--note", " "],
  ["session", "close", "--abandoned", "--without-gate", "--note", "x"],
  ...closeFlagAsNote,
]

const everyRefused = () =>
  Effect.forEach(refusedForms, (words) =>
    Effect.map(mainRun(words), (run) => {
      expect({ words, status: run.status, out: run.out }).toEqual({
        words,
        status: 2,
        out: [],
      })
    }),
  )

describe("review's flags", () => {
  it("parses --client, --scope and --reason", () => {
    const words = [...toClaude, "--scope", ReviewScopes.SinceLast]
    expect(parsed("review", ...words, "--reason", "x", "--attest")).toEqual(
      Result.succeed(
        new RunReview({
          waive: false,
          attest: true,
          follow: false,
          command: new Review({
            client: Option.some(Clients.Claude),
            scope: Option.some(ReviewScopes.SinceLast),
            reason: Option.some("x"),
          }),
        }),
      ),
    )
  })

  it("keeps the legacy invocation, its flags all absent", () => {
    expect(parsed("review", "--attest")).toEqual(
      Result.succeed(
        new RunReview({ waive: false, attest: true, follow: false }),
      ),
    )
  })

  it("refuses every malformed form", () => {
    Arr.forEach(refusedForms, (words) => {
      expect(Result.isFailure(parsed(...words))).toBe(true)
    })
  })
})

describe("close --finished --without-gate", () => {
  it("parses with --attest and a note", () => {
    const words = ["--finished", "--attest", "--without-gate", "--note", "x"]
    expect(parsed("session", "close", ...words)).toEqual(
      Result.succeed(
        new FinishSession({ note: "x", attest: true, withoutGate: true }),
      ),
    )
  })

  it("keeps the legacy note of a close with no waiver (F3)", () => {
    const abandoned = ["--abandoned", "--note", "--attest"]
    expect(parsed("session", "close", ...abandoned)).toEqual(
      Result.succeed(
        new CloseSession({ how: CloseKinds.Abandoned, note: "--attest" }),
      ),
    )
    const finished = ["--finished", "--attest", "--note", "--abandoned"]
    expect(parsed("session", "close", ...finished)).toEqual(
      Result.succeed(new FinishSession({ note: "--abandoned", attest: true })),
    )
  })
})

describe("the refused forms through main", () => {
  it.effect("each exits 2 with stdout empty", everyRefused)
})
