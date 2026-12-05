// The open session's costs as `status` shows them (dogfood-20 owner ruling
// 6): every attempt in log order with its recorded cost or
// `CostUnrecorded`, and totals by client, each a sum with how many attempts
// gave a value. Codex's lack of dollars is never counted as missing, an
// attempt the owner ended is counted apart, the clients are never summed
// together, and an earlier session's attempt is counted nowhere.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  ClaudeCost,
  type ClaudeModelUsage,
  CodexCost,
  type CodexTokens,
  NoCostReported,
  type ReportedCost,
  StepCostRecorded,
} from "../../src/domain/step-cost.ts"
import {
  CostUnrecorded,
  TotalOverflowed,
} from "../../src/domain/step-cost-totals.ts"
import {
  noSessionCosts,
  sessionCosts,
} from "../../src/features/step-cost-totals.ts"

const op = (id: string) => OpId.make(id)

/** No token field. */
const noTokens: CodexTokens = {
  input_tokens: Option.none(),
  cached_input_tokens: Option.none(),
  cache_write_input_tokens: Option.none(),
  output_tokens: Option.none(),
  reasoning_output_tokens: Option.none(),
}

/** An Opus entry with only `outputTokens`. */
const opusOutput = (output: number): ClaudeModelUsage => ({
  model: "Opus",
  inputTokens: Option.none(),
  cacheReadInputTokens: Option.none(),
  cacheCreationInputTokens: Option.none(),
  outputTokens: Option.some(output),
  thinkingTokens: Option.none(),
  costUSD: Option.none(),
})

/** A Claude cost of one result. */
const claude = (dollars: Option.Option<number>, output: number) =>
  new ClaudeCost({
    results: 1,
    endedOnResult: true,
    dollars,
    byModel: [opusOutput(output)],
  })

/** A Codex cost of one turn with `input_tokens` alone. */
const codex = (input: number) =>
  new CodexCost({
    turns: 1,
    model: "gpt",
    tokens: { ...noTokens, input_tokens: Option.some(input) },
  })

/** The cost record of `opId`. */
const recorded = (opId: OpId, client: Client, reported: ReportedCost) =>
  new StepCostRecorded({ opId, client, reported })

const implement = {
  opId: op("i"),
  role: Roles.Implementer,
  client: Clients.Claude,
}
const review = { opId: op("r1"), role: Roles.Reviewer, client: Clients.Codex }
const ownerEnded = {
  opId: op("c1"),
  role: Roles.Corrector,
  client: Clients.Claude,
}
const review2 = { opId: op("r2"), role: Roles.Reviewer, client: Clients.Codex }
const correct2 = {
  opId: op("c2"),
  role: Roles.Corrector,
  client: Clients.Claude,
}

/** The open session's attempts, in log order. */
const attempts = [implement, review, ownerEnded, review2, correct2]

/** The log: an earlier session's costed attempt, then the open session's. */
const events = [
  recorded(op("old"), Clients.Claude, claude(Option.some(9), 100)),
  recorded(implement.opId, Clients.Claude, claude(Option.some(2), 10)),
  recorded(review.opId, Clients.Codex, codex(100)),
  recorded(review2.opId, Clients.Codex, new NoCostReported()),
  recorded(correct2.opId, Clients.Claude, claude(Option.none(), 5)),
]

/** The entry `status` shows for `attempt` with `cost`. */
const entry = (
  attempt: { readonly opId: OpId; readonly role: string },
  cost: unknown,
) => ({ opId: attempt.opId, role: attempt.role, cost })

describe("the open session's costs", () => {
  it("lists each attempt and totals each client apart", () => {
    const costs = sessionCosts(attempts, events)
    expect(costs.attempts).toEqual([
      entry(implement, claude(Option.some(2), 10)),
      entry(review, codex(100)),
      entry(ownerEnded, new CostUnrecorded()),
      entry(review2, new NoCostReported()),
      entry(correct2, claude(Option.none(), 5)),
    ])
    expect(costs.totals[Clients.Claude]).toEqual({
      attempts: 3,
      reported: 2,
      withoutDollars: 1,
      unreported: 0,
      unrecorded: 1,
      dollars: { sum: 2, from: 1 },
      byModel: {
        Opus: {
          inputTokens: Option.none(),
          cacheReadInputTokens: Option.none(),
          cacheCreationInputTokens: Option.none(),
          outputTokens: Option.some({ sum: 15, from: 2 }),
          thinkingTokens: Option.none(),
          costUSD: Option.none(),
        },
      },
    })
    expect(costs.totals[Clients.Codex]).toEqual({
      attempts: 2,
      reported: 1,
      unreported: 1,
      unrecorded: 0,
      tokens: {
        ...noTokens,
        input_tokens: Option.some({ sum: 100, from: 1 }),
      },
    })
  })

  it("a token sum past the bound overflows; the others stay totals", () => {
    const big = new CodexCost({
      turns: 1,
      model: "gpt",
      tokens: {
        ...noTokens,
        input_tokens: Option.some(Number.MAX_SAFE_INTEGER),
        output_tokens: Option.some(3),
      },
    })
    const costs = sessionCosts(
      [review, review2],
      [
        recorded(review.opId, Clients.Codex, big),
        recorded(review2.opId, Clients.Codex, codex(1)),
      ],
    )
    expect(costs.totals[Clients.Codex].tokens).toEqual({
      ...noTokens,
      input_tokens: Option.some(new TotalOverflowed({ from: 2 })),
      output_tokens: Option.some({ sum: 3, from: 1 }),
    })
  })

  it("with no session open, the zero value", () => {
    expect(noSessionCosts).toEqual({
      attempts: [],
      totals: {
        [Clients.Claude]: {
          attempts: 0,
          reported: 0,
          withoutDollars: 0,
          unreported: 0,
          unrecorded: 0,
          dollars: { sum: 0, from: 0 },
          byModel: {},
        },
        [Clients.Codex]: {
          attempts: 0,
          reported: 0,
          unreported: 0,
          unrecorded: 0,
          tokens: noTokens,
        },
      },
    })
    expect(sessionCosts([], events)).toEqual(noSessionCosts)
  })
})
