// Each launch prints its own cost (dogfood-20 owner ruling 5; finding F9 of
// review mxapq7tl-1e2s79), read from what the CLI's `main` printed: an
// `implement` and a `review` with different known costs, each stdout decoded
// as the one `AttemptRecorded` it holds, whose `cost` is the `reported` of
// the `StepCostRecorded` with its own op id in the log. The fake `claude`
// prints a result with no cost fields, and the fake `codex` one turn of
// input 22308 and output 5 (production-harness-clients.ts), so a CLI that
// printed the other attempt's cost, or any cost other than the record's,
// fails here.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { LogPosition } from "../../src/domain/events.ts"
import { verifiedReviewProfile } from "../../src/domain/profiles.ts"
import {
  ClaudeCost,
  CodexCost,
  StepCostRecorded,
} from "../../src/domain/step-cost.ts"
import { openLogReader } from "../../src/runtime/state-read.ts"
import { busyMillis } from "../runtime/state-read-files-fixtures.ts"
import { printedAttempt } from "./launch-output-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withHome } from "./production-harness-home.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import { cli, openedSession } from "./production-harness-run.ts"

/** The cost of the fake `claude`'s run: one result, no dollars, no models. */
const claudeKnown = new ClaudeCost({
  results: 1,
  endedOnResult: true,
  dollars: Option.none(),
  byModel: [],
})

/** The cost of the fake `codex`'s run: one turn, input 22308, output 5. */
const codexKnown = new CodexCost({
  turns: 1,
  model: verifiedReviewProfile.model,
  tokens: {
    input_tokens: Option.some(22308),
    cached_input_tokens: Option.none(),
    cache_write_input_tokens: Option.none(),
    output_tokens: Option.some(5),
    reasoning_output_tokens: Option.none(),
  },
})

/** The cost records in the layout's log, read through the production reader. */
const costRecordsOf = (layout: Layout) =>
  Effect.scoped(
    Effect.gen(function* () {
      const reader = yield* Effect.flatMap(
        openLogReader(`${layout.state}/log.sqlite`, busyMillis),
        Effect.fromOption,
      )
      const read = yield* reader.versionedFrom(LogPosition.make(0))
      return Arr.filter(
        Arr.map(read.events, (logged) => logged.event),
        Schema.is(StepCostRecorded),
      )
    }),
  )

/** The `reported` of the record whose op id is `opId`. */
const recordedFor = (records: ReadonlyArray<StepCostRecorded>, opId: string) =>
  Option.map(
    Arr.findFirst(records, (record) => record.opId === opId),
    (record) => record.reported,
  )

const eachPrintsItsOwn = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      const implement = yield* printedAttempt(
        yield* cli(layout, ["implement", "--waive"]),
      )
      const review = yield* printedAttempt(
        yield* cli(layout, ["review", "--waive", "--attest"], withHome(layout)),
      )
      expect(implement.cost).toEqual(claudeKnown)
      expect(review.cost).toEqual(codexKnown)
      const records = yield* costRecordsOf(layout)
      expect(Arr.length(records)).toBe(2)
      expect(recordedFor(records, implement.opId)).toEqual(
        Option.some(implement.cost),
      )
      expect(recordedFor(records, review.opId)).toEqual(
        Option.some(review.cost),
      )
    }),
  )

describe("each launch prints its own cost (dogfood-20)", () => {
  it.effect(
    "implement and review, each AttemptRecorded.cost its own record's",
    eachPrintsItsOwn,
    endToEndMillis,
  )
})
