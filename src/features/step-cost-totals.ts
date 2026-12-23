// The open session's costs for `status` (dogfood-20 owner ruling 6): each
// attempt's recorded cost, or `CostUnrecorded`, and the totals by client.
// Each attempt counts under the client its `Intended` names, as exactly one
// of reported, unreported or unrecorded, so a total never hides a missing
// step (design, adversarial review finding 4); each total says how many
// attempts gave a value. A cost is matched to its attempt by op id, so an
// earlier session's record is never counted.
import { Array as Arr, HashMap, Option, Record, Schema, Tuple } from "effect"
import { type Client, Clients } from "../domain/clients.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { Role } from "../domain/roles.ts"
import {
  ClaudeCost,
  type ClaudeModelUsage,
  CodexCost,
  type CodexTokens,
  type ReportedCost,
  StepCostRecorded,
} from "../domain/step-cost.ts"
import {
  type AttemptCost,
  type ClaudeModelTotals,
  type ClaudeTotals,
  type CodexTotals,
  CostUnrecorded,
  type SessionCosts,
  type ShownCost,
} from "../domain/step-cost-totals.ts"
import { dollarTotal, tokenTotalOver, totalOver } from "./cost-totals.ts"

/** An attempt of the open session: its op, role and client. */
export interface CostedAttempt {
  readonly opId: OpId
  readonly role: Role
  readonly client: Client
}

/** An attempt with the cost `status` shows for it. */
interface Shown {
  readonly attempt: CostedAttempt
  readonly cost: ShownCost
}

/** The count fields of a Claude model entry: every field but its name. */
type ClaudeCountField = Exclude<keyof ClaudeModelUsage, "model">

const isUnrecorded = Schema.is(CostUnrecorded)

/**
 * The open session's costs: `attempts`, in log order, each with the
 * `reported` value of the `StepCostRecorded` among `events` whose op id is
 * its own, or {@link domain/step-cost-totals!CostUnrecorded}; and the
 * totals of each client's attempts. No attempts give the zero value.
 */
export const sessionCosts = (
  attempts: ReadonlyArray<CostedAttempt>,
  events: ReadonlyArray<ProjectEvent>,
): SessionCosts => {
  const shown = Arr.map(attempts, shownWith(costIndex(events)))
  return {
    attempts: Arr.map(shown, attemptCost),
    totals: {
      [Clients.Claude]: claudeTotals(costsOf(shown, Clients.Claude)),
      [Clients.Codex]: codexTotals(costsOf(shown, Clients.Codex)),
    },
  }
}

/**
 * The `reported` value of each op's last `StepCostRecorded`, by op id.
 * Built once over the log by {@link costIndex}, so showing the cost of R
 * ops over E events reads the events once, not R times (correction 3,
 * finding F1).
 */
export type CostIndex = HashMap.HashMap<OpId, ReportedCost>

/**
 * The cost index of `events`: one pass over the `StepCostRecorded` among
 * them, a later record of an op replacing an earlier one, so each op keeps
 * its last.
 */
export const costIndex = (events: ReadonlyArray<ProjectEvent>): CostIndex =>
  HashMap.fromIterable(
    Arr.map(Arr.filter(events, Schema.is(StepCostRecorded)), keyedByOp),
  )

/**
 * The cost shown for op `opId`: the `reported` value of its last
 * `StepCostRecorded` in `index`, or `CostUnrecorded` when it has none.
 * `task status` shows each task review's cost this way (ruling 7).
 */
export const shownCost = (index: CostIndex, opId: OpId): ShownCost =>
  Option.getOrElse(HashMap.get(index, opId), unrecorded)

/** The cost shown for an op with no record. */
const unrecorded = (): ShownCost => new CostUnrecorded()

/** A cost record as an index entry, keyed by its op id. */
const keyedByOp = (record: StepCostRecorded) =>
  Tuple.make(record.opId, record.reported)

/** An attempt with its shown cost from `index`. */
const shownWith =
  (index: CostIndex) =>
  (attempt: CostedAttempt): Shown => ({
    attempt,
    cost: shownCost(index, attempt.opId),
  })

/** The entry `status` lists for a shown attempt. */
const attemptCost = (shown: Shown): AttemptCost => ({
  opId: shown.attempt.opId,
  role: shown.attempt.role,
  cost: shown.cost,
})

/** The shown costs of `client`'s attempts. */
const costsOf = (
  shown: ReadonlyArray<Shown>,
  client: Client,
): ReadonlyArray<ShownCost> =>
  Arr.map(Arr.filter(shown, ranOn(client)), costOfShown)

/** Whether a shown attempt ran on `client`. */
const ranOn =
  (client: Client) =>
  (shown: Shown): boolean =>
    shown.attempt.client === client

/** A shown attempt's cost. */
const costOfShown = (shown: Shown): ShownCost => shown.cost

/**
 * The counts every client's totals share: all attempts, the `reported` ones,
 * the unrecorded ones, and the rest as unreported, so each attempt is
 * exactly one of the three.
 */
const counts = (costs: ReadonlyArray<ShownCost>, reported: number) => {
  const unrecorded = Arr.length(Arr.filter(costs, isUnrecorded))
  return {
    attempts: Arr.length(costs),
    reported,
    unreported: Arr.length(costs) - reported - unrecorded,
    unrecorded,
  }
}

/** Claude's totals over the shown costs of its attempts. */
const claudeTotals = (costs: ReadonlyArray<ShownCost>): ClaudeTotals => {
  const reported = Arr.filter(costs, Schema.is(ClaudeCost))
  const dollars = Arr.map(reported, dollarsOf)
  return {
    ...counts(costs, Arr.length(reported)),
    withoutDollars: Arr.length(Arr.filter(dollars, Option.isNone)),
    dollars: dollarTotal(Arr.getSomes(dollars)),
    byModel: Record.map(
      Arr.groupBy(Arr.flatMap(reported, modelsOf), modelName),
      modelTotals,
    ),
  }
}

/** Codex's totals over the shown costs of its attempts. */
const codexTotals = (costs: ReadonlyArray<ShownCost>): CodexTotals => {
  const reported = Arr.map(Arr.filter(costs, Schema.is(CodexCost)), tokensOf)
  const total = tokenTotalOver<keyof CodexTokens>(reported)
  return {
    ...counts(costs, Arr.length(reported)),
    tokens: {
      input_tokens: total("input_tokens"),
      cached_input_tokens: total("cached_input_tokens"),
      cache_write_input_tokens: total("cache_write_input_tokens"),
      output_tokens: total("output_tokens"),
      reasoning_output_tokens: total("reasoning_output_tokens"),
    },
  }
}

/** A Claude cost's dollars. */
const dollarsOf = (cost: ClaudeCost) => cost.dollars

/** A Claude cost's models. */
const modelsOf = (cost: ClaudeCost) => cost.byModel

/** A model entry's name. */
const modelName = (usage: ClaudeModelUsage) => usage.model

/** A Codex cost's tokens. */
const tokensOf = (cost: CodexCost) => cost.tokens

/** One model's totals over its entries from the reported attempts. */
const modelTotals = (
  usages: ReadonlyArray<ClaudeModelUsage>,
): ClaudeModelTotals => {
  const total = tokenTotalOver<ClaudeCountField>(usages)
  return {
    inputTokens: total("inputTokens"),
    cacheReadInputTokens: total("cacheReadInputTokens"),
    cacheCreationInputTokens: total("cacheCreationInputTokens"),
    outputTokens: total("outputTokens"),
    thinkingTokens: total("thinkingTokens"),
    costUSD: totalOver<ClaudeCountField>(usages, dollarTotal)("costUSD"),
  }
}

// Built as the module loads from the functions above it, so it stays last.
/** The costs of an open session with no attempts, and of no session. */
export const noSessionCosts: SessionCosts = sessionCosts(
  Arr.empty(),
  Arr.empty(),
)
