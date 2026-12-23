// What justified each row of `tl account`, as Markdown (dogfood-40b2
// rulings 1 to 3), rendered from the account's one structure: one line per
// row, numbered as the rows are, and for a correction its copy and each
// finding of the review it corrected, answered or left out, never "open";
// the owner's notes and a free-form copy whole, in a fenced block no line
// of them can close. Paths are code spans and other text is written
// reversibly, as everywhere in the account (account.ts); text printed whole
// is fenced by account-fenced.ts.
import { Array as Arr, Boolean, Match, Option, String as Str } from "effect"
import type {
  CandidateUnreadable,
  ContractCopy,
  CopyShown,
  CorrectionJustified,
  OverruleShown,
  RowJustification,
  ShownFinding,
} from "../domain/account-justification.ts"
import {
  type Account,
  type AccountRow,
  unknownField,
} from "../domain/account.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import { fenced } from "./account-fenced.ts"
import { markdownPath } from "./account-markdown-path.ts"
import { rowWords } from "./account-words.ts"

/** What a row with no justification reads (ruling 3). */
export const noJustification = "no justification recorded"

/** The justification section's lines (see the module comment). */
export const whyLines = (account: Account): ReadonlyArray<string> => [
  Str.empty,
  "## Justification",
  Str.empty,
  ...Arr.map(account.copyProblems, problemLine),
  ...Arr.flatMap(account.rows, rowJustification(account.justifications)),
  ...Arr.flatMap(account.unchangedCorrections, (correction) =>
    correctionLines(unchangedLead, correction),
  ),
  ...Arr.map(account.namedFindings, namedFindingLine),
]

/** What each line of a correction that changed no path begins with. */
const unchangedLead = "- changed no path, correction"

/**
 * A finding a logged change names that no contract copy shows (review
 * mxnbusg2-bevhyn F4): id, severity, path, overrule, changes.
 */
const namedFindingLine = (finding: ShownFinding): string =>
  Str.ReducerConcat.combineAll([
    `- finding ${reversiblyPrintable(finding.qualifiedId)} `,
    `(${reversiblyPrintable(finding.severity)})${pathText(finding)}: `,
    `shown by no correction's copy${overruledText(finding)}`,
    namedText(finding),
  ])

/** A candidate copy that could not be read (ruling 1). */
const problemLine = (problem: CandidateUnreadable): string =>
  Str.ReducerConcat.combineAll([
    `- findings copy unreadable: ${markdownPath(problem.path)}: `,
    reversiblyPrintable(problem.detail),
  ])

/** The lines of row `index`'s justification. */
const rowJustification =
  (justifications: ReadonlyArray<RowJustification>) =>
  (row: AccountRow, index: number): ReadonlyArray<string> =>
    Option.match(Arr.get(justifications, index), {
      onNone: () => [`${leadOf(row, index)}: ${noJustification}`],
      onSome: justifiedLines(leadOf(row, index)),
    })

/** What each line of row `index` begins with: its number and its kind. */
const leadOf = (row: AccountRow, index: number): string =>
  `- row ${String(index + 1)}, ${rowWords[row.kind]}`

/** The lines of one justification after the row's `lead`. */
const justifiedLines =
  (lead: string) =>
  (justification: RowJustification): ReadonlyArray<string> =>
    Match.valueTags(justification, {
      TaskJustified: (task) => [
        Str.ReducerConcat.combineAll([
          `${lead}: task ${markdownPath(task.taskPath)}, `,
          `digest ${task.taskSha256}`,
        ]),
        `${lead}: prior work present at open: ${pathList(task.priorWork)}`,
      ],
      CorrectionJustified: (correction) => correctionLines(lead, correction),
      ChangeJustified: (change) => [
        `${lead}: note: ${reversiblyPrintable(change.note)}`,
        `${lead}: names ${idList(change.named)}`,
      ],
      BackUpJustified: (backUp) => [
        `${lead}: note: ${reversiblyPrintable(backUp.note)}`,
      ],
      NotJustified: () => [`${lead}: ${noJustification}`],
    })

/** A correction's lines: the review it answered, then its copy's. */
const correctionLines = (
  lead: string,
  correction: CorrectionJustified,
): ReadonlyArray<string> => {
  const named = `${lead} ${String(correction.round)}`
  const review = Option.getOrElse(correction.reviewOpId, () => unknownField)
  return [
    `${named}: corrects review ${review}`,
    ...copyLines(named, correction.copy),
  ]
}

/** A copy's lines after the row's `lead`. */
const copyLines = (lead: string, copy: CopyShown): ReadonlyArray<string> =>
  Match.valueTags(copy, {
    ContractCopy: (found) => contractLines(lead, found),
    FreeFormCopy: (found) => [
      `${lead}: findings copy ${markdownPath(found.path)}, free-form:`,
      ...fenced(found.text),
    ],
    CopyMissing: (missing) => [missingLine(lead, missing.sha256)],
    HandoffUnreadable: (unreadable) => [
      Str.ReducerConcat.combineAll([
        `${lead}: handoff unreadable: ${unreadable.reviewOpId}: `,
        reversiblyPrintable(unreadable.detail),
      ]),
      ...Option.match(unreadable.copyMissing, {
        onNone: () => Arr.empty(),
        onSome: (missing) => [missingLine(lead, missing.sha256)],
      }),
    ],
  })

/** The line of a copy missing, its approved digest `digest`. */
const missingLine = (lead: string, digest: Option.Option<string>): string =>
  `${lead}: findings copy missing; ${missingText(digest)}`

/** Why the copy is missing: no digest recorded, or no file holding it. */
const missingText = (digest: Option.Option<string>): string =>
  Option.match(digest, {
    onNone: () => "no findings digest recorded",
    onSome: (sha256) => `no file holds digest ${sha256}`,
  })

/** A contract copy's lines: its path, each finding, then the notes. */
const contractLines = (
  lead: string,
  copy: ContractCopy,
): ReadonlyArray<string> => [
  `${lead}: findings copy ${markdownPath(copy.path)}`,
  ...Arr.map([...copy.answered, ...copy.leftOut], findingLine(lead)),
  ...Option.match(copy.notes, {
    onNone: () => [`${lead}: no owner's notes`],
    onSome: (notes) => [`${lead}: owner's notes:`, ...fenced(notes)],
  }),
]

/** One finding's line: id, severity, path, edit, status, changes. */
const findingLine =
  (lead: string) =>
  (finding: ShownFinding): string =>
    Str.ReducerConcat.combineAll([
      `${lead}: finding ${reversiblyPrintable(finding.qualifiedId)} `,
      `(${reversiblyPrintable(finding.severity)})${pathText(finding)}`,
      `${editedText(finding)}: ${statusText(finding)}${namedText(finding)}`,
    ])

/** The path a finding names, when it names one. */
const pathText = (finding: ShownFinding): string =>
  Option.match(finding.path, {
    onNone: () => Str.empty,
    onSome: (path) => `, path ${markdownPath(path)}`,
  })

/** The copy's edited or missing `File:` line, beside the path. */
const editedText = (finding: ShownFinding): string =>
  Option.match(finding.edited, {
    onNone: () => Str.empty,
    onSome: (edited) =>
      Match.valueTags(edited, {
        FileLineEdited: (line) =>
          `, File: line edited to ${markdownPath(line.line)}`,
        FileLineMissing: () => ", File: line missing",
      }),
  })

/** Answered or left out, then overruled or not; never "open" (ruling 3). */
const statusText = (finding: ShownFinding): string =>
  `${answeredText(finding)}${overruledText(finding)}`

/** Answered by a correction's round, or left out by the copy. */
const answeredText = (finding: ShownFinding): string =>
  Option.match(finding.answeredBy, {
    onNone: () => "left out",
    onSome: (round) => `answered by correction ${String(round)}`,
  })

/** The finding's overrule with its ruling, or that it was not overruled. */
const overruledText = (finding: ShownFinding): string =>
  Option.match(finding.overruled, {
    onNone: () => notOverruled(finding),
    onSome: overruleText,
  })

/** A finding not overruled: an answered one has no settlement recorded. */
const notOverruled = (finding: ShownFinding): string =>
  Option.isSome(finding.answeredBy)
    ? "; not overruled; no settlement recorded"
    : "; not overruled"

/** An overrule with its ruling. */
const overruleText = (overrule: OverruleShown): string =>
  Str.ReducerConcat.combineAll([
    `; overruled, ruling ${overrule.rulingId}: `,
    `${reversiblyPrintable(overrule.ruling)}; note: `,
    reversiblyPrintable(overrule.note),
  ])

/** The logged changes whose note names the finding, if any. */
const namedText = (finding: ShownFinding): string =>
  Boolean.match(Arr.isReadonlyArrayEmpty(finding.namedBy), {
    onTrue: () => Str.empty,
    onFalse: () =>
      `; named by logged change ${Arr.join(finding.namedBy, ", ")}`,
  })

/** Paths as code spans, or "none". */
const pathList = (paths: ReadonlyArray<string>): string =>
  Arr.isReadonlyArrayEmpty(paths)
    ? "none"
    : Arr.join(Arr.map(paths, markdownPath), ", ")

/** Finding ids written reversibly, or "no finding". */
const idList = (ids: ReadonlyArray<string>): string =>
  Arr.isReadonlyArrayEmpty(ids)
    ? "no finding"
    : Arr.join(Arr.map(ids, reversiblyPrintable), ", ")
