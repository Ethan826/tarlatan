// `overrule <reviewOpId>:<findingId>` outside the review's correction
// through the CLI's `main` over the production composition (dogfood-55
// ruling 8, fact 1): after a re-review, F1 of the first review is
// overruled by its qualified id; the command exits 0 and prints the
// `FindingOverruledElsewhere` it appended as JSON, as it prints a
// `FindingOverruled`; a second overrule of it exits 1 with
// `FindingOverruledAlready`. Counterexample: a batch appended and then a
// failure to print it.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  FindingOverruled,
  FindingOverruledElsewhere,
} from "../../src/domain/events.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { cli, openedSession, succeeded } from "./production-harness-run.ts"
import {
  type CliRun,
  configOf,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"

/** What a run printed on stdout, decoded by `schema` from its JSON. */
const printedAs = <A, I>(schema: Schema.Codec<A, I>, run: CliRun) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(
    Arr.join(run.out, "\n"),
  )

const note = "Answered by the re-review."

/** Codex on every round, as production-rulings.test.ts runs it. */
const codexEveryRound = { clients: { reviewer: Clients.Codex } }

const overruledElsewhere = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      writeConfig(layout, configOf(layout, codexEveryRound))
      yield* openedSession(layout)
      yield* succeeded(layout, ["implement", "--waive"])
      const reviewWithTwo = withHome(layout, {
        env: { FAKE_MESSAGE: twoFindings.twoFindingsReviewMessage },
      })
      yield* succeeded(layout, ["review", "--waive", "--attest"], reviewWithTwo)
      const first = yield* printedAs(
        FindingOverruled,
        yield* succeeded(layout, ["overrule", "F2", "--note", note]),
      )
      yield* succeeded(layout, ["review", "--waive", "--attest"], reviewWithTwo)
      const qualified = `${first.reviewOpId}:F1`
      const run = yield* succeeded(layout, [
        "overrule",
        qualified,
        "--note",
        note,
      ])
      expect(run.status).toBe(0)
      const printed = yield* printedAs(FindingOverruledElsewhere, run)
      expect([printed.reviewOpId, printed.findingId, printed.note]).toEqual([
        first.reviewOpId,
        "F1",
        note,
      ])
      const again = yield* cli(layout, ["overrule", qualified, "--note", note])
      expect([again.status, again.out]).toEqual([1, []])
      expect(Arr.join(again.err, "\n")).toContain("FindingOverruledAlready")
    }),
  )

describe("overrule elsewhere through the CLI", () => {
  it.effect(
    "exits 0 and prints the FindingOverruledElsewhere it appended",
    overruledElsewhere,
    endToEndMillis,
  )
})
