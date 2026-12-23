// One finding of a corrected review as `tl account` shows it (dogfood-40b2
// rulings 2 and 3): by qualified id and recorded severity; the path its
// recorded `file` names, a trailing `:<digits>` removed, with the copy's
// edited or missing `File:` line beside it, never in its place; answered by
// a correction or left out by its copy; overruled with its ruling, or not;
// and each logged change whose note names its qualified id. Pure and total.
import { Array as Arr, Option, String } from "effect"
import {
  type CopySectionRead,
  FileLineEdited,
  FileLineMissing,
  type OverruleShown,
  type ShownFinding,
} from "../domain/account-justification.ts"
import type {
  ChangeRecorded,
  FindingOverruled,
  RulingAdded,
} from "../domain/events.ts"
import { type Finding, qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"

/**
 * What the session recorded that a finding's showing reads: the owner's
 * overrules and rulings, and the logged changes.
 */
export interface FindingRecords {
  readonly overrules: ReadonlyArray<FindingOverruled>
  readonly rulings: ReadonlyArray<RulingAdded>
  readonly changes: ReadonlyArray<ChangeRecorded>
}

/** The copy's `File:` line where it differs from the recorded `file`. */
type EditedLine = FileLineEdited | FileLineMissing

/** A trailing line number, `:` and digits, on a finding's `file`. */
const lineSuffix = /:[0-9]+$/

/** What separates the tokens of a note: white space only (ruling R8). */
const tokenSeparators = /\s+/u

/** What a directory's path and the paths under it are joined by. */
const pathSeparator = "/"

/**
 * Finding `finding` of review `reviewOpId` as shown, with the copy's
 * section `section` for it (none when the copy left it out), answered by
 * the correction of round `answeredBy` (none when left out).
 */
export const shownFinding = (
  records: FindingRecords,
  reviewOpId: OpId,
  finding: Finding,
  section: Option.Option<CopySectionRead>,
  answeredBy: Option.Option<number>,
): ShownFinding => {
  const qualifiedId = qualifiedFindingId(reviewOpId, finding.id)
  return {
    qualifiedId,
    severity: finding.severity,
    path: Option.map(finding.file, namedPath),
    edited: Option.flatMap(section, editedLine(finding.file)),
    answeredBy,
    overruled: overruleOf(records, reviewOpId, finding.id),
    namedBy: changesNaming(records, qualifiedId),
  }
}

/**
 * The path a finding's recorded `file` names: the file with a trailing
 * `:<digits>` removed (ruling 2).
 */
export const namedPath = (file: string): string =>
  String.replace(lineSuffix, String.empty)(file)

/**
 * Whether the finding path `named` names `path`: it is that path, or a
 * directory above it (a prefix ending at a `/`).
 */
export const namesPath = (named: string, path: string): boolean =>
  path === named || String.startsWith(directoryOf(named))(path)

/**
 * The qualified finding ids among `known` that `note` names, in the order
 * of `known` (ruling 3; owner ruling R8): a token is the text between
 * white space, and a token names an id only when it equals it. No
 * punctuation is stripped and no token is shortened, so `op:F2,` and
 * `op:F2.!` name nothing unless recorded as such; an unmatched token names
 * nothing, which leaves a change unattributed rather than misattributed.
 */
export const namedIds = (
  note: string,
  known: ReadonlyArray<string>,
): ReadonlyArray<string> => Arr.filter(known, (id) => notesId(note, id))

/** Whether `note` holds a token equal to `id` (see {@link namedIds}). */
const notesId = (note: string, id: string): boolean =>
  Arr.contains(String.split(note, tokenSeparators), id)

/** `named` as a directory: ending in exactly one `/`. */
const directoryOf = (named: string): string =>
  String.endsWith(pathSeparator)(named) ? named : `${named}${pathSeparator}`

/**
 * The copy's `File:` line for a finding whose recorded `file` is `file`:
 * none when it names that file, or when neither names one; edited when it
 * names another; missing when the finding names a file and the copy none.
 */
const editedLine =
  (file: Option.Option<string>) =>
  (section: CopySectionRead): Option.Option<EditedLine> =>
    Option.match(section.fileLine, {
      onNone: () =>
        Option.isSome(file)
          ? Option.some(new FileLineMissing())
          : Option.none(),
      onSome: (line) =>
        Option.contains(file, line)
          ? Option.none()
          : Option.some(new FileLineEdited({ line })),
    })

/**
 * The last overrule of finding `findingId` of review `reviewOpId`, with
 * the text of the ruling appended beside it.
 */
const overruleOf = (
  records: FindingRecords,
  reviewOpId: OpId,
  findingId: string,
): Option.Option<OverruleShown> =>
  Option.map(
    Arr.findLast(records.overrules, isOverruleOf(reviewOpId, findingId)),
    overruleShown(records.rulings),
  )

/** Whether `overrule` overrules finding `findingId` of `reviewOpId`. */
const isOverruleOf =
  (reviewOpId: OpId, findingId: string) =>
  (overrule: FindingOverruled): boolean =>
    overrule.reviewOpId === reviewOpId && overrule.findingId === findingId

/** An overrule as shown, with its ruling's text. */
const overruleShown =
  (rulings: ReadonlyArray<RulingAdded>) =>
  (overrule: FindingOverruled): OverruleShown => ({
    rulingId: overrule.rulingId,
    ruling: rulingText(rulings, overrule),
    note: overrule.note,
  })

/** The text of the ruling an overrule appended; empty when not recorded. */
const rulingText = (
  rulings: ReadonlyArray<RulingAdded>,
  overrule: FindingOverruled,
): string =>
  Option.match(Arr.findLast(rulings, isRuling(overrule.rulingId)), {
    onNone: () => String.empty,
    onSome: textOf,
  })

/** Whether `ruling` is ruling `rulingId`. */
const isRuling =
  (rulingId: string) =>
  (ruling: RulingAdded): boolean =>
    ruling.rulingId === rulingId

/** A ruling's text. */
const textOf = (ruling: RulingAdded): string => ruling.text

/**
 * The operations of the changes whose note holds `qualifiedId` as a whole
 * token (see {@link namedIds}).
 */
const changesNaming = (
  records: FindingRecords,
  qualifiedId: string,
): ReadonlyArray<OpId> =>
  Arr.map(Arr.filter(records.changes, notesIt(qualifiedId)), opOf)

/** Whether a change's note holds `qualifiedId` as a whole token. */
const notesIt =
  (qualifiedId: string) =>
  (change: ChangeRecorded): boolean =>
    notesId(change.note, qualifiedId)

/** A change's operation. */
const opOf = (change: ChangeRecorded): OpId => change.opId
