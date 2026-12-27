// The awaited review's lines of `next`'s text and the unprintable-id mark,
// apart from next.ts because they hold the finding rules. Since dogfood-54
// each finding of the awaited review reads its disposition in the finding
// ledger, in the account's words (owner ruling 2), and keeps its line
// whatever the disposition; the ledger's other entries follow
// (next-ledger.ts).
import { Array as Arr, Boolean, Option, String } from "effect"
import type { LedgerFinding } from "../domain/account-ledger.ts"
import type { FindingLedgerReport } from "../domain/finding-ledger-report.ts"
import { findingReference } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { AwaitedFinding, AwaitedReview } from "../domain/next.ts"
import { copyableArgument } from "../domain/printable.ts"
import { dispositionWords } from "./account-ledger.ts"
import {
  entryFindingText,
  findingsOfReview,
  ledgerFindingText,
  otherLedgerLines,
} from "./next-ledger.ts"

/** Anything that names a finding by its qualified id. */
interface Named {
  readonly qualifiedId: string
}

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
 * The awaited review's line, then one line per finding of it, then the
 * ledger's other lines; one line saying none with no review, then the
 * ledger's lines. A finding of the awaited review is paired with the
 * ledger's entry at its place among that review's entries when the two
 * name the same qualified id; an entry of the awaited review left
 * unpaired, such as a stopped review's finding read from its handoff,
 * gets a line of its own after them, so each entry has at most one line.
 */
export const reviewLines = (
  review: Option.Option<AwaitedReview>,
  ledger: FindingLedgerReport,
): ReadonlyArray<string> => [
  ...Option.match(review, {
    onNone: () => [`awaited review: ${none}`],
    onSome: (awaited) => awaitedLines(awaited, ledger),
  }),
  ...otherLedgerLines(ledger, Option.map(review, opIdOf)),
]

/** A review's operation. */
const opIdOf = (review: AwaitedReview): OpId => review.opId

/** The awaited review's line and one line per finding of it. */
const awaitedLines = (
  awaited: AwaitedReview,
  ledger: FindingLedgerReport,
): ReadonlyArray<string> => {
  const entries = findingsOfReview(ledger.entries, awaited.opId)
  return [
    `awaited review: ${awaited.opId}`,
    ...Arr.map(awaited.findings, awaitedText(entries)),
    ...Arr.map(Arr.filter(entries, unpairedIn(awaited)), unpairedText),
  ]
}

/** The line of the finding at `index`, paired among `entries`. */
const awaitedText =
  (entries: ReadonlyArray<LedgerFinding>) =>
  (finding: AwaitedFinding, index: number): string =>
    findingText(finding, pairedAt(entries, index, finding.qualifiedId))

/** Whether the entry at `index` is paired with no finding of `awaited`. */
const unpairedIn =
  (awaited: AwaitedReview) =>
  (entry: LedgerFinding, index: number): boolean =>
    Option.isNone(pairedAt(awaited.findings, index, entry.qualifiedId))

/** The item at `index` of `items` when it names `qualifiedId`. */
const pairedAt = <A extends Named>(
  items: ReadonlyArray<A>,
  index: number,
  qualifiedId: string,
): Option.Option<A> =>
  Option.filter(Arr.get(items, index), namesId(qualifiedId))

/** Whether an item names `qualifiedId`. */
const namesId =
  (qualifiedId: string) =>
  (item: Named): boolean =>
    item.qualifiedId === qualifiedId

/**
 * One finding: its qualified id, severity and its disposition in the
 * ledger, `entry`'s (owner ruling 2); with no entry, whether it is
 * overruled, as before dogfood-54. An id not made only of A-Z a-z 0-9 . _
 * - is shown escaped for reading and marked with {@link unprintableMark}:
 * no argument is offered for it (the owner's rulings R7 and R8).
 */
const findingText = (
  finding: AwaitedFinding,
  entry: Option.Option<LedgerFinding>,
): string => {
  const { qualifiedId, severity } = finding
  const line = ledgerFindingText(qualifiedId, severity, wordOf(finding, entry))
  return `${line}${markOf(qualifiedId)}`
}

/** A finding's word: its entry's disposition, else today's word. */
const wordOf = (
  finding: AwaitedFinding,
  entry: Option.Option<LedgerFinding>,
): string =>
  Option.match(entry, {
    onNone: () => overruledWord(finding),
    onSome: (paired) => dispositionWords(paired.disposition),
  })

/** An entry of the awaited review with no recorded finding to pair. */
const unpairedText = (entry: LedgerFinding): string =>
  `${entryFindingText(entry)}${markOf(entry.qualifiedId)}`

/** The mark after a finding whose id may not be offered as an argument. */
const markOf = (qualifiedId: string) =>
  Boolean.match(copyableQualifiedId(qualifiedId), {
    onTrue: () => String.empty,
    onFalse: () => ` ${unprintableMark}`,
  })

/** Whether a finding is overruled, in the word `next` printed before. */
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
