// A reviewer's findings (plan "Outcomes and usable attempts", decision
// P8): the reviewer ends its final message with a fenced JSON block that
// lists them. An empty list means the review asks for no changes; a
// missing or malformed block makes the step `Unclassified`. The owner
// edits a draft of them into the findings file a correction receives.
// Finding ids restart in each review, so the owner names one as
// `<reviewOpId>:<findingId>` (dogfood-14).
import { Array as Arr, Option, Schema, String } from "effect"
import { OpId } from "./ids.ts"

const nonEmpty = Schema.String.check(Schema.isNonEmpty())

/**
 * One finding: the reviewer's `id` for it, its `severity` as the reviewer
 * wrote it, the `file` it concerns when it concerns one, and a `summary`.
 * Every text is non-empty. Severity is free text: the plan names no set
 * of severities, and the owner reads it in the draft.
 */
export const Finding = Schema.Struct({
  id: nonEmpty,
  severity: nonEmpty,
  file: Schema.OptionFromOptionalKey(nonEmpty),
  summary: nonEmpty,
})
/** A finding; see {@link Finding}. */
export type Finding = typeof Finding.Type

/** A review's findings, in the reviewer's order; empty means none. */
export const Findings = Schema.Array(Finding)
/** A review's findings; see {@link Findings}. */
export type Findings = typeof Findings.Type

/**
 * The reviewer's final message holds no fenced block tagged `json`. The
 * brief asks for exactly one: two or more are {@link MalformedFindings},
 * whatever they hold (dogfood-39 ruling 3), so no block of a doubled reply
 * is read.
 */
export class NoFindingsBlock extends Schema.TaggedError<NoFindingsBlock>()(
  "NoFindingsBlock",
  {},
) {}

/**
 * The reviewer's final message holds two or more `json` blocks (dogfood-39
 * ruling 3), or its one `json` block is not a list of findings: it is not
 * JSON, or an entry lacks a field or has an empty one. `reason` is the
 * decoder's message.
 */
export class MalformedFindings extends Schema.TaggedError<MalformedFindings>()(
  "MalformedFindings",
  { reason: Schema.String },
) {}

/**
 * A finding as the owner names it to `overrule`: the review's op id when
 * the word is qualified, none when it is bare, and the finding id.
 */
export interface FindingReference {
  readonly reviewOpId: Option.Option<OpId>
  readonly findingId: string
}

/**
 * The separator of a qualified finding id, `<reviewOpId>:<findingId>`
 * (dogfood-14 owner ruling 6). An op id never holds it, so the text before
 * the first one names the review.
 */
const qualifierSeparator = ":"

/**
 * Finding `findingId` of review `reviewOpId` as one word,
 * `<reviewOpId>:<findingId>` (dogfood-14 owner ruling 6): finding ids
 * restart in each review, so the review's op id says which one is meant.
 * A finding id that holds `:` is kept as it is, so `R2:F1` of review `op`
 * is `op:R2:F1`, which {@link findingReference} reads back.
 */
export const qualifiedFindingId = (
  reviewOpId: OpId,
  findingId: string,
): string => `${reviewOpId}${qualifierSeparator}${findingId}`

/**
 * Reads `word` as a finding reference (dogfood-14 owner ruling 6): it is
 * qualified when it holds `:` and the text before its first `:` decodes as
 * an `OpId`, and the rest, possibly empty, is the finding id; otherwise
 * the whole word is a bare finding id, as before. So `op-1:F2` names `F2`
 * of review `op-1`, `op-1:R2:F1` names `R2:F1` of it, and `:F1` or `a b:F1`
 * stay bare.
 */
export const findingReference = (word: string): FindingReference =>
  Option.getOrElse(qualifiedReference(word), () => ({
    reviewOpId: Option.none(),
    findingId: word,
  }))

/**
 * The qualified reading of `word`, when it holds `:` and its text before the
 * first one is an op id.
 */
const qualifiedReference = (word: string): Option.Option<FindingReference> => {
  const parts = String.split(word, qualifierSeparator)
  const rest = Arr.join(Arr.drop(parts, 1), qualifierSeparator)
  const asReference = (reviewOpId: OpId): FindingReference => ({
    reviewOpId: Option.some(reviewOpId),
    findingId: rest,
  })
  return Arr.length(parts) > 1
    ? Option.map(
        Option.flatMap(Arr.head(parts), Schema.decodeUnknownOption(OpId)),
        asReference,
      )
    : Option.none()
}
