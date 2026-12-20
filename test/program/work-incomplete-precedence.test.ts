// Dogfood-45 ruling 3a: judge the clean client's path changes before
// applying the marker, and retain the client's own failure outcomes.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { PathsDeleted, Finished } from "../../src/domain/events.ts"
import {
  Crashed,
  MaxTurns,
  ProtectedPathChanged,
  RateLimited,
  Unclassified,
  type StepOutcome,
} from "../../src/domain/outcomes.ts"
import { Windows } from "../../src/domain/window.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import {
  claudeUsageLimit,
  usageLimitFields,
} from "../fixtures/clients/claude-usage-limit.ts"
import {
  exitedWith,
  killedBy,
  type ClientScript,
} from "../fixtures/clients/fake-client.ts"
import { modifiedRecord, rawOutput } from "./drift-fixtures.ts"
import { eventsWhere, implemented } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

const marker = "Work incomplete: proofs failed"
const marked = claudeReview(marker)
const oldBlob = "a".repeat(40)
const missingBlob = "0".repeat(40)
const deletion = `:100644 000000 ${oldBlob} ${missingBlob} D\0gone\0`

const pathsOutcome =
  (records: ReadonlyArray<string>, outcome: StepOutcome) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      harness.snapshotScript.pathChanges = Option.some(rawOutput(records))
      const result = yield* implemented(harness, marked)
      expect(result.outcome).toEqual(outcome)
      const events = yield* eventsWhere(harness, Schema.is(PathsDeleted))
      expect(events.map((event) => [event.opId, event.paths])).toEqual([
        [result.opId, ["gone"]],
      ])
    })

const markedRateLimit = {
  ...claudeUsageLimit,
  lines: [
    ...claudeUsageLimit.lines.slice(0, -1),
    JSON.stringify({ ...usageLimitFields, result: marker }),
  ],
}

const markedMaxTurns = {
  lines: [
    JSON.stringify({
      type: "result",
      subtype: "error_max_turns",
      is_error: true,
      num_turns: 2,
      result: marker,
    }),
  ],
  exit: exitedWith(1),
}

const failureOutcome =
  (script: ClientScript, outcome: StepOutcome) => (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      const result = yield* implemented(harness, script)
      expect(result.outcome).toEqual(outcome)
      const finished = yield* eventsWhere(harness, Schema.is(Finished))
      expect(finished.map((event) => event.outcome)).toEqual([outcome])
    })

const protectedChange = pathsOutcome(
  [modifiedRecord("pkg/AGENTS.md"), deletion],
  new ProtectedPathChanged({ paths: ["pkg/AGENTS.md"] }),
)
const deleted = pathsOutcome([deletion], new Unclassified())
const crashed = failureOutcome(
  { ...marked, exit: killedBy("SIGKILL") },
  new Crashed({ signal: "SIGKILL" }),
)
const limited = failureOutcome(
  markedRateLimit,
  new RateLimited({ windows: [Windows.FiveHour] }),
)
const maxTurns = failureOutcome(markedMaxTurns, new MaxTurns())

describe("incomplete work verdict precedence", () => {
  it.effect("a protected path wins, and deletions are recorded", () =>
    withHarness({}, protectedChange),
  )
  it.effect("a stopped edit still reports deletions", () =>
    withHarness({}, deleted),
  )
  it.effect("a marked crash keeps its outcome", () => withHarness({}, crashed))
  it.effect("a marked rate limit keeps its outcome", () =>
    withHarness({}, limited),
  )
  it.effect("a marked turn limit keeps its outcome", () =>
    withHarness({}, maxTurns),
  )
})
