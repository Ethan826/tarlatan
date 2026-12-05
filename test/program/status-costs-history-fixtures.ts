// Shared steps of the status cost history test: the published streams, the
// costs they give, a correction left incomplete, and an attempt as the log
// holds it. Split from status-costs-history.test.ts; its full header is
// there.
import { Array as Arr, Effect, Option, Schema, String } from "effect"
import { TextEncoder } from "node:util"
import type { Clients } from "../../src/domain/clients.ts"
import { Finished, Intended, ProjectLogError } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import type { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { verifiedReviewProfile } from "../../src/domain/profiles.ts"
import type { Roles } from "../../src/domain/roles.ts"
import {
  ClaudeCost,
  type ClaudeModelUsage,
  CodexCost,
  type CodexTokens,
  type NoCostReported,
  StepCostRecorded,
} from "../../src/domain/step-cost.ts"
import { corrected, correctorEdit } from "./handoff-steps.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** A Claude stream of one result with `dollars` and Opus's `output`. */
export const claudeBytes = (dollars: number, output: number) =>
  new TextEncoder().encode(
    JSON.stringify({
      type: "result",
      total_cost_usd: dollars,
      modelUsage: { Opus: { outputTokens: output } },
    }) + "\n",
  )

/** A Codex stream of one turn whose usage is `input_tokens` alone. */
export const codexBytes = (input: number) =>
  new TextEncoder().encode(
    JSON.stringify({
      type: "turn.completed",
      usage: { input_tokens: input },
    }) + "\n",
  )

/** Publishes `bytes` in place of the next published raw files. */
export const publishRaw = (harness: Harness, bytes: Uint8Array) => {
  harness.inject.publishedBytes = Option.some((path) =>
    String.endsWith(".raw.jsonl")(path) ? Option.some(bytes) : Option.none(),
  )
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

/** A Claude cost of one result that ended the stream. */
export const claude = (dollars: Option.Option<number>, output: number) =>
  new ClaudeCost({
    results: 1,
    endedOnResult: true,
    dollars,
    byModel: [opusOutput(output)],
  })

/** No Codex token field. */
export const noTokens: CodexTokens = {
  input_tokens: Option.none(),
  cached_input_tokens: Option.none(),
  cache_write_input_tokens: Option.none(),
  output_tokens: Option.none(),
  reasoning_output_tokens: Option.none(),
}

/** The Codex cost of one turn with `input_tokens` 100. */
export const codexHundred = new CodexCost({
  turns: 1,
  model: verifiedReviewProfile.model,
  tokens: { ...noTokens, input_tokens: Option.some(100) },
})

/** The entry `status` lists for an attempt. */
export const entry = (opId: OpId, role: string, cost: unknown) => ({
  opId,
  role,
  cost,
})

/** The last `Intended` in the log. */
const lastIntent = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findLast(events, Schema.is(Intended))),
  )

/**
 * Runs `correct --waive` with batch F failing, so the attempt stays
 * incomplete; returns its intent. The waiver is needed because this is the
 * history's third Claude launch, which meets a quota hold (as in
 * rounds.test.ts).
 */
export const incompleteCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    yield* Effect.exit(corrected(harness, correctorEdit, { waive: true }))
    harness.inject.appendFails = Option.none()
    return yield* lastIntent(harness)
  })

/**
 * An attempt as the log would hold it: an intent like `template` for `opId`,
 * `role` and `client`, its `Finished` with `outcome`, and its cost.
 */
export const loggedAttempt = (
  template: Intended,
  attempt: {
    readonly opId: OpId
    readonly role: typeof Roles.Reviewer | typeof Roles.Corrector
    readonly client: typeof Clients.Claude | typeof Clients.Codex
    readonly outcome: Success | ChangesRequested
    readonly cost: ClaudeCost | NoCostReported
  },
) => [
  new Intended({
    opId: attempt.opId,
    tranche: template.tranche,
    step: { role: attempt.role, round: 1 },
    baseRevision: template.baseRevision,
    grantId: template.grantId,
    client: attempt.client,
    waiverId: Option.none(),
  }),
  new Finished({ opId: attempt.opId, outcome: attempt.outcome, endedAt: 0 }),
  new StepCostRecorded({
    opId: attempt.opId,
    client: attempt.client,
    reported: attempt.cost,
  }),
]
