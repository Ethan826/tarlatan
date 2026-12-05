// What `status` shows of the open session's costs (dogfood-20 owner ruling
// 6, the coordinator's calls on finding F5): each attempt's recorded cost,
// or that it has none, and the session's totals by client. A total says how
// many attempts gave a value, so a field some attempts lack is shown as
// partial, never as a smaller whole; Claude's and Codex's tokens are never
// summed together, since they count differently (design, adversarial
// review finding 6). `task status` shows each task review's cost the same
// way (ruling 7).
import { Schema } from "effect"
import { Clients } from "./clients.ts"
import { OpId } from "./ids.ts"
import { Role } from "./roles.ts"
import { ReportedCost } from "./step-cost.ts"

/** A count of attempts, from 0. */
const attemptCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/**
 * An attempt or task review with no `StepCostRecorded`: ended by the owner,
 * still running or crashed, or recorded before this release.
 */
export class CostUnrecorded extends Schema.TaggedClass<CostUnrecorded>()(
  "CostUnrecorded",
  {},
) {}

/** A cost as shown: the recorded one, or {@link CostUnrecorded}. */
export const ShownCost = Schema.Union([ReportedCost, CostUnrecorded])
/** A cost as shown; see {@link ShownCost}. */
export type ShownCost = typeof ShownCost.Type

/** One attempt of the open session with its cost, in log order. */
export const AttemptCost = Schema.Struct({
  opId: OpId,
  role: Role,
  cost: ShownCost,
})
/** One attempt's cost; see {@link AttemptCost}. */
export type AttemptCost = typeof AttemptCost.Type

/**
 * A total over attempts: `sum` of the values present and `from`, how many
 * attempts gave one.
 */
export const Total = Schema.Struct({
  sum: Schema.Finite,
  from: attemptCount,
})
/** A total; see {@link Total}. */
export type Total = typeof Total.Type

const totalOverflowedClass = Schema.TaggedClass<TotalOverflowed>()
/**
 * A total whose sum is out of range, in place of the {@link Total}: a token
 * sum that would pass `Number.MAX_SAFE_INTEGER`, or a dollar sum that is not
 * finite (two valid amounts near `Number.MAX_VALUE`; the coordinator's ruling
 * R2 on review finding F5). `from` attempts gave a value.
 */
export class TotalOverflowed extends totalOverflowedClass("TotalOverflowed", {
  from: attemptCount,
}) {}

/** A total, or that its sum overflowed; see the members. */
export const CheckedTotal = Schema.Union([Total, TotalOverflowed])
/** A total, or that its sum overflowed; see {@link CheckedTotal}. */
export type CheckedTotal = typeof CheckedTotal.Type

/** A total that may be absent: no attempt gave a value. */
const optionalTotal = Schema.OptionFromOptionalKey(CheckedTotal)

/**
 * One Claude model's totals under Claude's field names; a field no reported
 * attempt gave is absent.
 */
export const ClaudeModelTotals = Schema.Struct({
  inputTokens: optionalTotal,
  cacheReadInputTokens: optionalTotal,
  cacheCreationInputTokens: optionalTotal,
  outputTokens: optionalTotal,
  thinkingTokens: optionalTotal,
  costUSD: optionalTotal,
})
/** One model's totals; see {@link ClaudeModelTotals}. */
export type ClaudeModelTotals = typeof ClaudeModelTotals.Type

/**
 * The session's Claude attempts: `attempts` counts them all, each exactly one
 * of `reported` (a `ClaudeCost`), `unreported` (`NoCostReported` or
 * `CostRawUnreadable`) or `unrecorded` (no cost record); `withoutDollars`
 * counts the reported ones with no dollars; `dollars` totals the reported
 * dollars and `byModel` each model's fields, keyed by model name.
 */
export const ClaudeTotals = Schema.Struct({
  attempts: attemptCount,
  reported: attemptCount,
  withoutDollars: attemptCount,
  unreported: attemptCount,
  unrecorded: attemptCount,
  dollars: CheckedTotal,
  byModel: Schema.Record(Schema.String, ClaudeModelTotals),
})
/** The Claude totals; see {@link ClaudeTotals}. */
export type ClaudeTotals = typeof ClaudeTotals.Type

/**
 * Codex's token totals under Codex's field names; a field no reported attempt
 * gave is absent.
 */
export const CodexTokenTotals = Schema.Struct({
  input_tokens: optionalTotal,
  cached_input_tokens: optionalTotal,
  cache_write_input_tokens: optionalTotal,
  output_tokens: optionalTotal,
  reasoning_output_tokens: optionalTotal,
})
/** Codex's token totals; see {@link CodexTokenTotals}. */
export type CodexTokenTotals = typeof CodexTokenTotals.Type

/**
 * The session's Codex attempts, counted as Claude's are; Codex reports no
 * dollars, which is never counted as missing.
 */
export const CodexTotals = Schema.Struct({
  attempts: attemptCount,
  reported: attemptCount,
  unreported: attemptCount,
  unrecorded: attemptCount,
  tokens: CodexTokenTotals,
})
/** The Codex totals; see {@link CodexTotals}. */
export type CodexTotals = typeof CodexTotals.Type

/**
 * The open session's costs: each attempt in log order, and the totals by
 * client. With no session open, no attempts and zero totals.
 */
export const SessionCosts = Schema.Struct({
  attempts: Schema.Array(AttemptCost),
  totals: Schema.Struct({
    [Clients.Claude]: ClaudeTotals,
    [Clients.Codex]: CodexTotals,
  }),
})
/** The open session's costs; see {@link SessionCosts}. */
export type SessionCosts = typeof SessionCosts.Type
