// `tl account`'s section "Findings" as Markdown (dogfood-53, ruling 4),
// rendered from the account's one structure, last in the account: one line
// per finding, in the order Features gives them (reviews in log order,
// findings in the reviewer's order), with its qualified id, its severity
// as recorded, its path when it names one, its disposition and what that
// rests on: the ruling for an overruled finding, the change, who logged
// it, the evidence and the review for a settled one (dogfood-56), the
// correction's round
// and operation and the review that saw the answer for an answered one;
// then the settlement that awaits a review, when it has one, with its
// reason, when it has one (dogfood-57 ruling 2);
// one line for a review whose findings cannot be known, in its place; then
// one line counting each disposition, the unreadable reviews on their own.
// With no entry it says that no finding was raised. Paths are code spans
// and other text is written reversibly, as everywhere in the account.
import { Array as Arr, Match, Option, Schema, String as Str } from "effect"
import {
  type CitedCorrection,
  type FindingDisposition,
  LedgerAnsweredNotReviewed,
  LedgerAnsweredReviewed,
  type LedgerEntry,
  LedgerFinding,
  LedgerNotAttributable,
  LedgerOpen,
  LedgerOverruled,
  LedgerSettled,
  LedgerSuperseded,
  LedgerUnreadable,
} from "../domain/account-ledger.ts"
import type { Account } from "../domain/account.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { markdownPath } from "./account-markdown-path.ts"
import { notCountedText } from "./settlement-not-counted.ts"

/** One disposition: whether a disposition is it, and its words. */
export interface DispositionKind {
  /** Whether `disposition` is this one. */
  readonly is: (disposition: FindingDisposition) => boolean
  /** What it reads in the section. */
  readonly words: string
}

/**
 * Each disposition and what it reads, in the order of ruling 1, which the
 * closing line counts them in.
 */
export const dispositionKinds: ReadonlyArray<DispositionKind> = [
  { is: Schema.is(LedgerOverruled), words: "overruled" },
  { is: Schema.is(LedgerSettled), words: "settled" },
  { is: Schema.is(LedgerAnsweredReviewed), words: "answered, reviewed" },
  {
    is: Schema.is(LedgerAnsweredNotReviewed),
    words: "answered, not reviewed",
  },
  { is: Schema.is(LedgerNotAttributable), words: "not attributable" },
  { is: Schema.is(LedgerSuperseded), words: "superseded" },
  { is: Schema.is(LedgerOpen), words: "open" },
]

/** What `disposition` reads (ruling 1). */
export const dispositionWords = (disposition: FindingDisposition): string =>
  Option.match(
    Arr.findFirst(dispositionKinds, (kind) => kind.is(disposition)),
    { onNone: () => Str.empty, onSome: (kind) => kind.words },
  )

/**
 * What a finding's disposition reads where the text of `next` gives it:
 * its words, then the awaiting settlement, when it has one (dogfood-56
 * ruling 12).
 */
export const entryWords = (finding: LedgerFinding): string =>
  `${dispositionWords(finding.disposition)}${awaitingText(finding)}`

/**
 * What follows a finding's disposition when it has a settlement awaiting
 * a review (dogfood-56 ruling 12), with the reason the settlement gives,
 * when it gives one (dogfood-57 ruling 2); nothing otherwise.
 */
export const awaitingText = (finding: LedgerFinding): string =>
  Option.match(finding.awaitingSettlement, {
    onNone: () => Str.empty,
    onSome: (awaiting) =>
      Str.ReducerConcat.combineAll([
        `; settlement by change ${awaiting.changeOpId} awaits a review`,
        notCountedText(awaiting.notCounted),
      ]),
  })

/** What the section reads when the session's reviews raised no finding. */
export const noFindingRaised = "- the session's reviews raised no finding"

/** What a review whose findings cannot be known reads (ruling 5). */
export const findingsUnreadable = "findings unreadable"

/** The section's lines (see the module comment). */
export const ledgerLines = (account: Account): ReadonlyArray<string> => [
  Str.empty,
  "## Findings",
  Str.empty,
  ...(Arr.isReadonlyArrayEmpty(account.findings)
    ? [noFindingRaised]
    : [...Arr.map(account.findings, entryLine), countLine(account.findings)]),
]

/**
 * The count of `entries`: the findings, each disposition's count in the
 * order of ruling 1, and the unreadable reviews on their own, when any.
 * The text of `next` ends its findings with it too (dogfood-54 ruling 1).
 */
export const ledgerCount = (entries: ReadonlyArray<LedgerEntry>): string => {
  const findings = Arr.filter(entries, Schema.is(LedgerFinding))
  const unreadable = Arr.length(
    Arr.filter(entries, Schema.is(LedgerUnreadable)),
  )
  return Str.ReducerConcat.combineAll([
    `${counted(Arr.length(findings), "finding", "findings")}: `,
    Arr.join(Arr.map(dispositionKinds, kindCount(findings)), "; "),
    unreadable === 0 ? Str.empty : unreadableText(unreadable),
  ])
}

/** The closing line: the count, as a list item. */
const countLine = (entries: ReadonlyArray<LedgerEntry>): string =>
  `- ${ledgerCount(entries)}`

/** One entry's line: a finding, or a review unreadable. */
const entryLine = (entry: LedgerEntry): string =>
  Match.valueTags(entry, {
    LedgerFinding: findingLine,
    LedgerUnreadable: (unreadable) =>
      Str.ReducerConcat.combineAll([
        `- review ${unreadable.reviewOpId}: ${findingsUnreadable}: `,
        reversiblyPrintable(unreadable.reason),
      ]),
  })

/** A finding's line: id, severity, path, disposition and its ground. */
const findingLine = (finding: LedgerFinding): string =>
  Str.ReducerConcat.combineAll([
    `- finding ${reversiblyPrintable(finding.qualifiedId)} `,
    `(${reversiblyPrintable(finding.severity)})${pathText(finding.path)}: `,
    dispositionWords(finding.disposition),
    groundText(finding.disposition),
    awaitingText(finding),
  ])

/** The path a finding names, when it names one. */
const pathText = (path: Option.Option<string>): string =>
  Option.match(path, {
    onNone: () => Str.empty,
    onSome: (named) => `, path ${markdownPath(named)}`,
  })

/** What a disposition rests on, after its words. */
const groundText = (disposition: FindingDisposition): string =>
  Match.valueTags(disposition, {
    LedgerOverruled: (overruled) =>
      Str.ReducerConcat.combineAll([
        `, ruling ${overruled.overrule.rulingId}: `,
        `${reversiblyPrintable(overruled.overrule.ruling)}; note: `,
        reversiblyPrintable(overruled.overrule.note),
      ]),
    LedgerSettled: (settled) =>
      Str.ReducerConcat.combineAll([
        `, by change ${settled.settlement.changeOpId}, logged by `,
        `${settled.settlement.by}; evidence: `,
        `${reversiblyPrintable(settled.settlement.evidence)}; `,
        `seen by review ${settled.reviewOpId}`,
      ]),
    LedgerAnsweredReviewed: (answered) =>
      Str.ReducerConcat.combineAll([
        `, ${correctionText(answered.correction)}, `,
        `seen by review ${answered.reviewOpId}`,
      ]),
    LedgerAnsweredNotReviewed: (answered) =>
      `, ${correctionText(answered.correction)}`,
    LedgerNotAttributable: (unattributed) =>
      `, ${correctionText(unattributed.correction)}`,
    LedgerSuperseded: () => Str.empty,
    LedgerOpen: () => Str.empty,
  })

/** A correction cited: its round and its operation. */
const correctionText = (cited: CitedCorrection): string =>
  `by correction ${String(cited.round)} (op ${cited.opId})`

/** A disposition's count among `findings`, with its words. */
const kindCount =
  (findings: ReadonlyArray<LedgerFinding>) =>
  (kind: DispositionKind): string => {
    const count = Arr.length(
      Arr.filter(findings, (each) => kind.is(each.disposition)),
    )
    return `${String(count)} ${kind.words}`
  }

/** The unreadable reviews, and that the findings listed may not be all. */
const unreadableText = (count: number): string =>
  Str.ReducerConcat.combineAll([
    `; ${counted(count, "review", "reviews")} with ${findingsUnreadable}, `,
    "so the findings listed may not be all",
  ])

/** `count` with the singular or plural noun. */
const counted = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`
