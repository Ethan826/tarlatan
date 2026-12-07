// The CLI's `session open` policy flags and `implement`'s and `correct`'s
// `--client` and `--reason` (dogfood-24 owner rulings 4, 7 and 19): parsing
// only. Each flag decodes, a client outside the vocabulary, a scope
// outside it, a repeated flag, a missing value and a value that is another
// flag word are usage errors; Codex in an editing role is a usage error
// with ruling 3's reason; `--reviewer` with any reviewer flag of its own is
// one; `implement --client codex` parses, for the rules to refuse.
// Counterexamples: accepting an unknown client; a flag swallowing the next
// flag.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { TrancheId } from "../../src/domain/ids.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Correct, Implement, SessionOpen } from "../../src/domain/session.ts"
import {
  OpenSession,
  parseArguments,
  RunCorrect,
  RunImplement,
} from "../../src/facade/cli-arguments.ts"
import { UsageError } from "../../src/facade/cli-flags.ts"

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

/** Whether `words` are refused as a usage error. */
const refused = (...words: ReadonlyArray<string>) =>
  Option.isSome(usageMessage(...words))

const claude = Clients.Claude
const codex = Clients.Codex
const tranche = TrancheId.make("t-1")
const open = ["session", "open", "--tranche", "t-1", "--task", "/t.md"]

const noEditingProfile =
  "Codex has no editing profile yet; only claude can implement or correct"

describe("session open's policy flags", () => {
  it("parses with no flag as before, and a flag as its value", () => {
    expect(parsed(...open)).toEqual(
      Result.succeed(new OpenSession({ tranche, taskFile: "/t.md" })),
    )
    const words = ["--first-reviewer", claude, "--between-scope"]
    expect(parsed(...open, ...words, ReviewScopes.Whole)).toEqual(
      Result.succeed(
        new OpenSession({
          tranche,
          taskFile: "/t.md",
          command: new SessionOpen({
            firstReviewer: Option.some(claude),
            betweenScope: Option.some(ReviewScopes.Whole),
          }),
        }),
      ),
    )
  })

  it("parses every flag in any order around the required ones", () => {
    const words = [
      ...["session", "open", "--implementer", claude, "--corrector", claude],
      ...["--tranche", "t-1", "--gate-reviewer", claude],
      ...["--between-reviewer", codex, "--task", "/t.md"],
    ]
    expect(parsed(...words)).toEqual(
      Result.succeed(
        new OpenSession({
          tranche,
          taskFile: "/t.md",
          command: new SessionOpen({
            implementer: Option.some(claude),
            corrector: Option.some(claude),
            betweenReviewer: Option.some(codex),
            gateReviewer: Option.some(claude),
          }),
        }),
      ),
    )
  })

  it("refuses an unknown client or scope, a repeated flag and no value", () => {
    expect(refused(...open, "--between-scope", "partial")).toBe(true)
    expect(refused(...open, "--gate-reviewer", "gpt")).toBe(true)
    expect(
      usageMessage(...open, "--reviewer", codex, "--reviewer", claude),
    ).toEqual(Option.some("--reviewer is given twice"))
    expect(usageMessage(...open, "--reviewer")).toEqual(
      Option.some("--reviewer needs a value"),
    )
  })

  it("refuses a flag whose value is another flag, naming it", () => {
    const words = ["session", "open", "--tranche", "t-1", "--reviewer"]
    expect(usageMessage(...words, "--task", "x")).toEqual(
      Option.some("--reviewer needs a value, not --task"),
    )
  })

  it("refuses --reviewer with each of the three reviewer flags", () => {
    const conflict = Option.some(
      "--reviewer goes with none of --first-reviewer, --between-reviewer " +
        "and --gate-reviewer",
    )
    const reviewerWith = (flag: string) =>
      usageMessage(...open, "--reviewer", codex, flag, claude)
    expect(reviewerWith("--first-reviewer")).toEqual(conflict)
    expect(reviewerWith("--between-reviewer")).toEqual(conflict)
    expect(reviewerWith("--gate-reviewer")).toEqual(conflict)
  })

  it("refuses Codex as implementer or corrector with ruling 3's reason", () => {
    expect(usageMessage(...open, "--implementer", codex)).toEqual(
      Option.some(`--implementer: ${noEditingProfile}`),
    )
    expect(usageMessage(...open, "--corrector", codex)).toEqual(
      Option.some(`--corrector: ${noEditingProfile}`),
    )
  })
})

describe("implement and correct take --client and --reason", () => {
  it("parses implement --client claude and correct with it", () => {
    expect(parsed("implement", "--client", claude)).toEqual(
      Result.succeed(
        new RunImplement({
          waive: false,
          follow: false,
          command: new Implement({ client: Option.some(claude) }),
        }),
      ),
    )
    expect(
      parsed("correct", "--findings", "f", "--client", claude, "--attest"),
    ).toEqual(
      Result.succeed(
        new RunCorrect({
          findingsFile: "f",
          waive: false,
          attest: true,
          follow: false,
          command: new Correct({ client: Option.some(claude) }),
        }),
      ),
    )
  })

  it("parses --client codex and a reason, which the rules judge", () => {
    expect(parsed("implement", "--client", codex, "--reason", "x")).toEqual(
      Result.succeed(
        new RunImplement({
          waive: false,
          follow: false,
          command: new Implement({
            client: Option.some(codex),
            reason: Option.some("x"),
          }),
        }),
      ),
    )
  })

  it("refuses an unknown client, an empty reason and a swallowed flag", () => {
    expect(refused("implement", "--client", "gpt")).toBe(true)
    expect(refused("correct", "--findings", "f", "--client", "gpt")).toBe(true)
    expect(refused("implement", "--reason", "")).toBe(true)
    expect(usageMessage("implement", "--client", "--waive")).toEqual(
      Option.some("--client needs a value, not --waive"),
    )
  })

  it("refuses a value shaped as a flag the command does not take", () => {
    expect(
      usageMessage("correct", "--findings", "--scope", "--attest"),
    ).toEqual(Option.some("--findings needs a value, not --scope"))
    expect(usageMessage("implement", "--reason", "--attset")).toEqual(
      Option.some("--reason needs a value, not --attset"),
    )
    expect(usageMessage(...open, "--reviewer", "--bogus")).toEqual(
      Option.some("--reviewer needs a value, not --bogus"),
    )
  })
})
