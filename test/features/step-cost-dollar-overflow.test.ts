// A dollar total whose sum is not finite (the coordinator's ruling R2 on
// finding F5 of review mxapq7tl-1e2s79): two valid amounts of
// `Number.MAX_VALUE` sum to Infinity, which the status schema's `Total`
// cannot hold, so a valid format-4 log made `status` fail to encode. The
// session's dollars and a model's `costUSD` are then `TotalOverflowed`, as a
// token sum past `Number.MAX_SAFE_INTEGER` is, and the report encodes
// through the status schema. A `dollarTotal` that summed without the check
// fails both the value and the encoding here.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ClaudeCost, StepCostRecorded } from "../../src/domain/step-cost.ts"
import { TotalOverflowed } from "../../src/domain/step-cost-totals.ts"
import { sessionCosts } from "../../src/features/step-cost-totals.ts"
import { StatusReport } from "../../src/program/status-report.ts"

/** A Claude cost whose dollars and Opus `costUSD` are `Number.MAX_VALUE`. */
const largest = new ClaudeCost({
  results: 1,
  endedOnResult: true,
  dollars: Option.some(Number.MAX_VALUE),
  byModel: [
    {
      model: "Opus",
      inputTokens: Option.none(),
      cacheReadInputTokens: Option.none(),
      cacheCreationInputTokens: Option.none(),
      outputTokens: Option.some(1),
      thinkingTokens: Option.none(),
      costUSD: Option.some(Number.MAX_VALUE),
    },
  ],
})

/** Two Claude attempts of the open session, each costing `largest`. */
const first = {
  opId: OpId.make("op-1"),
  role: Roles.Implementer,
  client: Clients.Claude,
}
const second = {
  opId: OpId.make("op-2"),
  role: Roles.Corrector,
  client: Clients.Claude,
}
const attempts = [first, second]

/** An attempt's cost record of `largest`. */
const costOf = (attempt: typeof first | typeof second) =>
  new StepCostRecorded({
    opId: attempt.opId,
    client: Clients.Claude,
    reported: largest,
  })

const events = [costOf(first), costOf(second)]

/** The `costs` field of the status report, as JSON. */
const CostsJson = Schema.toCodecJson(StatusReport.fields.costs)

describe("a dollar total past the largest finite number", () => {
  it.effect("is TotalOverflowed and encodes through the status schema", () =>
    Effect.gen(function* () {
      const costs = sessionCosts(attempts, events)
      const claude = costs.totals[Clients.Claude]
      expect(claude.dollars).toEqual(new TotalOverflowed({ from: 2 }))
      expect(claude.byModel).toEqual({
        Opus: {
          inputTokens: Option.none(),
          cacheReadInputTokens: Option.none(),
          cacheCreationInputTokens: Option.none(),
          outputTokens: Option.some({ sum: 2, from: 2 }),
          thinkingTokens: Option.none(),
          costUSD: Option.some(new TotalOverflowed({ from: 2 })),
        },
      })
      const encoded = yield* Schema.encodeUnknownEffect(CostsJson)(costs)
      expect(encoded).toMatchObject({
        totals: {
          [Clients.Claude]: {
            dollars: { _tag: "TotalOverflowed", from: 2 },
            byModel: {
              Opus: { costUSD: { _tag: "TotalOverflowed", from: 2 } },
            },
          },
        },
      })
    }),
  )

  it("one finite sum stays a Total", () => {
    const one = sessionCosts([first], [costOf(first)])
    expect(one.totals[Clients.Claude].dollars).toEqual({
      sum: Number.MAX_VALUE,
      from: 1,
    })
  })
})
