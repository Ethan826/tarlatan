// The awaited review's lines of `next`'s text and the unprintable-id mark,
// apart from next.ts because they hold the finding rules.
import { Array as Arr, Boolean, Option, String } from "effect"
import { findingReference } from "../domain/findings.ts"
import type { AwaitedFinding, AwaitedReview } from "../domain/next.ts"
import { copyableArgument } from "../domain/printable.ts"

/** What a line says when the report has nothing to show there. */
export const none = "none"

/**
 * What follows a finding whose id is not made only of A-Z a-z 0-9 . _ -
 * (Domain's `copyableArgument`), or stands in for such an id as an
 * `overrule` argument: the id as shown is for reading only, since typed
 * or pasted back through a shell it could name a different id
 * (dogfood-14 review 4 F1, review 5 F1 and F2, the owner's rulings R7 and
 * R8).
 */
export const unprintableMark = String.ReducerConcat.combineAll([
  "(id has unprintable characters; no argument offered: ",
  "take it from the findings file)",
])

/**
 * The awaited review's line, then one line per finding; one line saying none
 * with no review.
 */
export const reviewLines = (
  review: Option.Option<AwaitedReview>,
): ReadonlyArray<string> =>
  Option.match(review, {
    onNone: () => [`awaited review: ${none}`],
    onSome: (awaited) => [
      `awaited review: ${awaited.opId}`,
      ...Arr.map(awaited.findings, findingText),
    ],
  })

/**
 * One finding: its qualified id, severity and whether it is overruled.
 * An id not made only of A-Z a-z 0-9 . _ - is shown escaped for reading
 * and marked with {@link unprintableMark}: no argument is offered for it
 * (the owner's rulings R7 and R8).
 */
const findingText = (finding: AwaitedFinding) =>
  String.ReducerConcat.combineAll([
    `finding ${finding.qualifiedId} ${finding.severity} `,
    overruledWord(finding),
    markOf(finding),
  ])

/** The mark after a finding whose id may not be offered as an argument. */
const markOf = (finding: AwaitedFinding) =>
  Boolean.match(copyableQualifiedId(finding.qualifiedId), {
    onTrue: () => String.empty,
    onFalse: () => ` ${unprintableMark}`,
  })

/** Whether a finding is overruled, in the word `next` prints. */
const overruledWord = (finding: AwaitedFinding) =>
  finding.overruled ? "overruled" : "open"

/**
 * Whether qualified id `word` may be offered as an argument: it names a
 * review's op and a finding id that {@link copyableArgument} allows. The op
 * id is of that alphabet already, so only the finding id can fail.
 */
const copyableQualifiedId = (word: string): boolean => {
  const reference = findingReference(word)
  return (
    Option.isSome(reference.reviewOpId) && copyableArgument(reference.findingId)
  )
}
