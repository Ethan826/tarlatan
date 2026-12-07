// Where each setting of a session's client policy came from (client
// selection design, "Session"; dogfood-24 owner rulings 2 to 4): the
// default, the configuration or a `session open` flag, and how one level's
// settings resolve over the level below it, field by field.
import { Option, Record, Schema } from "effect"
import {
  ClientPolicy,
  defaultPolicy,
  type EditingClient,
} from "./client-policy.ts"
import type { Client } from "./clients.ts"
import { type ReviewScope, ReviewScopes } from "./review-scope.ts"

/**
 * Where a policy setting came from: the default policy, the configuration's
 * `clients` key, or a `session open` flag (dogfood-24 owner ruling 2). Each
 * level overrides the one before it, field by field.
 */
export const PolicySources = {
  Default: "default",
  Configuration: "configuration",
  Flag: "flag",
} as const

/** Schema for a setting's source, one of {@link PolicySources}. */
export const PolicySource = Schema.Literals(Record.values(PolicySources))
/** A setting's source, one of the values of {@link PolicySources}. */
export type PolicySource = typeof PolicySource.Type

/**
 * The source of each of a policy's six settings (dogfood-24 owner ruling
 * 2): the two editing roles, the three reviewers and the between scope.
 */
export const PolicySourceMap = Schema.Struct({
  implementer: PolicySource,
  corrector: PolicySource,
  first: PolicySource,
  between: PolicySource,
  gate: PolicySource,
  betweenScope: PolicySource,
})
/** Each setting's source; see {@link PolicySourceMap}. */
export type PolicySourceMap = typeof PolicySourceMap.Type

/** A resolved policy with the source of each of its settings. */
export const SourcedPolicy = Schema.Struct({
  policy: ClientPolicy,
  sources: PolicySourceMap,
})
/** A policy and its sources; see {@link SourcedPolicy}. */
export type SourcedPolicy = typeof SourcedPolicy.Type

/** The review settings one level gives, each none when it gives none. */
export interface ReviewSettings {
  readonly first: Option.Option<Client>
  readonly between: Option.Option<Client>
  readonly gate: Option.Option<Client>
  readonly betweenScope: Option.Option<ReviewScope>
}

/**
 * The settings one level gives (the configuration, or `session open`'s
 * flags), each none when the level leaves it to the level below.
 */
export interface PolicySettings extends ReviewSettings {
  readonly implementer: Option.Option<EditingClient>
  readonly corrector: Option.Option<EditingClient>
}

/** A level that gives no setting. */
export const noPolicySettings: PolicySettings = {
  implementer: Option.none(),
  corrector: Option.none(),
  first: Option.none(),
  between: Option.none(),
  gate: Option.none(),
  betweenScope: Option.none(),
}

/** The default policy with every setting's source `default`. */
export const defaultSourcedPolicy: SourcedPolicy = {
  policy: defaultPolicy,
  sources: {
    implementer: PolicySources.Default,
    corrector: PolicySources.Default,
    first: PolicySources.Default,
    between: PolicySources.Default,
    gate: PolicySources.Default,
    betweenScope: PolicySources.Default,
  },
}

/**
 * The plain map's review settings (design, "The policy"; dogfood-24 owner
 * rulings 3 and 4): `reviewer` first, between and gate, and the between
 * scope `scope` when one is given, else whole.
 */
export const plainSettings = (
  reviewer: Client,
  scope: Option.Option<ReviewScope>,
): ReviewSettings => ({
  first: Option.some(reviewer),
  between: Option.some(reviewer),
  gate: Option.some(reviewer),
  betweenScope: Option.orElse(scope, () => Option.some(ReviewScopes.Whole)),
})

/**
 * `settings` of the level `source` resolved over `below` (dogfood-24 owner
 * ruling 4): each setting given takes its value and the source `source`;
 * each left out keeps the value and the source it had below. A setting
 * given equal to the value below still takes `source`.
 */
export const resolvedPolicy = (
  below: SourcedPolicy,
  settings: PolicySettings,
  source: PolicySource,
): SourcedPolicy => ({
  policy: resolvedValues(below.policy, settings),
  sources: resolvedSources(below.sources, settings, source),
})

/** The policy with each setting given taking its place. */
const resolvedValues = (
  policy: ClientPolicy,
  settings: PolicySettings,
): ClientPolicy => ({
  implementer: Option.getOrElse(settings.implementer, () => policy.implementer),
  corrector: Option.getOrElse(settings.corrector, () => policy.corrector),
  review: {
    first: Option.getOrElse(settings.first, () => policy.review.first),
    between: Option.getOrElse(settings.between, () => policy.review.between),
    gate: Option.getOrElse(settings.gate, () => policy.review.gate),
    betweenScope: Option.getOrElse(
      settings.betweenScope,
      () => policy.review.betweenScope,
    ),
  },
})

/** The sources with each setting given taking `source`. */
const resolvedSources = (
  sources: PolicySourceMap,
  settings: PolicySettings,
  source: PolicySource,
): PolicySourceMap => {
  const sourceOf = (setting: Option.Option<unknown>, was: PolicySource) =>
    Option.isSome(setting) ? source : was
  return {
    implementer: sourceOf(settings.implementer, sources.implementer),
    corrector: sourceOf(settings.corrector, sources.corrector),
    first: sourceOf(settings.first, sources.first),
    between: sourceOf(settings.between, sources.between),
    gate: sourceOf(settings.gate, sources.gate),
    betweenScope: sourceOf(settings.betweenScope, sources.betweenScope),
  }
}
