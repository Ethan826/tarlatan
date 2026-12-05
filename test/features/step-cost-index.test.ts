// The cost index (correction 3, finding F1): built once over the log, it
// gives each op the `reported` value of its own last `StepCostRecorded`, and
// `CostUnrecorded` to an op with none, as a search of the log per op did.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  CodexCost,
  CostRawUnreadable,
  NoCostReported,
  StepCostRecorded,
} from "../../src/domain/step-cost.ts"
import { CostUnrecorded } from "../../src/domain/step-cost-totals.ts"
import { costIndex, shownCost } from "../../src/features/step-cost-totals.ts"

const op = (id: string) => OpId.make(id)

/** A Codex cost of one turn with `input_tokens` alone. */
const codex = (input: number) =>
  new CodexCost({
    turns: 1,
    model: "gpt",
    tokens: {
      input_tokens: Option.some(input),
      cached_input_tokens: Option.none(),
      cache_write_input_tokens: Option.none(),
      output_tokens: Option.none(),
      reasoning_output_tokens: Option.none(),
    },
  })

const events = [
  new StepCostRecorded({
    opId: op("a"),
    client: Clients.Codex,
    reported: new NoCostReported(),
  }),
  new StepCostRecorded({
    opId: op("b"),
    client: Clients.Codex,
    reported: codex(7),
  }),
  new StepCostRecorded({
    opId: op("a"),
    client: Clients.Codex,
    reported: new CostRawUnreadable({ reason: "gone" }),
  }),
]

describe("the cost index", () => {
  it("gives each op its own last record", () => {
    const index = costIndex(events)
    expect(shownCost(index, op("a"))).toEqual(
      new CostRawUnreadable({ reason: "gone" }),
    )
    expect(shownCost(index, op("b"))).toEqual(codex(7))
  })

  it("gives an op with no record CostUnrecorded", () => {
    expect(shownCost(costIndex(events), op("c"))).toEqual(new CostUnrecorded())
    expect(shownCost(costIndex([]), op("a"))).toEqual(new CostUnrecorded())
  })
})
