// A correction's row of `tl account` justified (dogfood-40b2 rulings 1 to
// 3) from what Program read for it (account-known.ts): the findings it
// could answer, as its review recorded them or its stopped review's
// handoff reported them at the recorded digest, never the editable copy;
// and the copy whose bytes hash to its approved digest. A copy that keeps
// the findings file contract shows each finding answered or left out and
// the owner's notes; any other is free-form, printed whole. Each path the
// correction changed is listed with the answered findings that name it.
// Pure and total.
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  ContractCopy,
  CopyMissing,
  type CopyReading,
  type CopySectionRead,
  type CopyShown,
  CorrectionJustified,
  FreeFormCopy,
  HandoffUnreadable,
  type PathFindings,
  type ShownFinding,
} from "../domain/account-justification.ts"
import type { AccountLink } from "../domain/account.ts"
import type { HandoffApproved } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import type { Sha256 } from "../domain/session.ts"
import { reviewOf } from "./account-corrections.ts"
import {
  type FindingRecords,
  namesPath,
  shownFinding,
} from "./account-finding-shown.ts"
import {
  type Answerable,
  changedPaths,
  type CopyRead,
  type CorrectionRead,
  type HeadedFinding,
} from "./account-known.ts"

/**
 * What a contract copy's findings are shown with: the session's records,
 * the review corrected, the correction's round and the copy's sections.
 */
interface Showing {
  readonly records: FindingRecords
  readonly reviewOpId: OpId
  readonly round: number
  readonly sections: ReadonlyArray<CopySectionRead>
}

/** The round of a correction link whose round is somehow not recorded. */
const unknownRound = 0

/**
 * Correction `link`'s justification from its read among `reads`: its
 * round, the review it corrected, its copy as shown, and each path it
 * changed with the answered findings that name it.
 */
export const correctionJustified = (
  records: FindingRecords,
  reads: ReadonlyArray<CorrectionRead>,
  link: AccountLink,
): CorrectionJustified =>
  Option.match(Arr.findFirst(reads, isReadOf(link.opId)), {
    onNone: () =>
      new CorrectionJustified({
        round: Option.getOrElse(link.round, () => unknownRound),
        reviewOpId: Option.none(),
        copy: new CopyMissing({ sha256: Option.none() }),
        paths: Arr.empty(),
      }),
    onSome: (read) => {
      const copy = copyShown(records, read)
      return new CorrectionJustified({
        round: read.need.round,
        reviewOpId: reviewOf(read.need),
        copy,
        paths: pathsAnswered(link, copy),
      })
    },
  })

/**
 * The justification of a correction the walk reached that has no row
 * because it changed no path (review mxnbusg2-bevhyn F3): its copy, read
 * as any correction's, and no path.
 */
export const unchangedJustified = (
  records: FindingRecords,
  read: CorrectionRead,
): CorrectionJustified =>
  new CorrectionJustified({
    round: read.need.round,
    reviewOpId: reviewOf(read.need),
    copy: copyShown(records, read),
    paths: Arr.empty(),
  })

/** Whether `read` is correction `opId`'s. */
const isReadOf =
  (opId: Option.Option<OpId>) =>
  (read: CorrectionRead): boolean =>
    Option.contains(opId, read.need.opId)

/**
 * The copy as shown: none approved, missing; a stopped review's handoff
 * unreadable, with the copy's absence beside it when no file holds the
 * approved digest (gate mxnuzell-xkvex0 F3); else by the contract, or
 * free-form.
 */
const copyShown = (records: FindingRecords, read: CorrectionRead): CopyShown =>
  Option.match(read.answerable, {
    onNone: () => new CopyMissing({ sha256: Option.none() }),
    onSome: (answerable) =>
      Result.match(answerable, {
        onFailure: (unreadable): CopyShown =>
          new HandoffUnreadable({
            reviewOpId: unreadable.reviewOpId,
            detail: unreadable.detail,
            copyMissing: Option.isNone(read.copy)
              ? Option.some(missingCopy(read))
              : Option.none(),
          }),
        onSuccess: (found) => foundCopy(records, read, found),
      }),
  })

/** The approved copy of `read`, missing. */
const missingCopy = (read: CorrectionRead): CopyMissing =>
  new CopyMissing({ sha256: Option.flatMap(read.need.approval, digestOf) })

/** The copy of a correction whose findings were read: by its digest. */
const foundCopy = (
  records: FindingRecords,
  read: CorrectionRead,
  answerable: Answerable,
): CopyShown =>
  Option.match(read.copy, {
    onNone: () => missingCopy(read),
    onSome: (copy) =>
      Option.match(copy.reading, {
        onNone: () => new FreeFormCopy({ path: copy.path, text: copy.text }),
        onSome: (reading) =>
          contractCopy(records, read.need.round, answerable, copy, reading),
      }),
  })

/** An approval's findings digest. */
const digestOf = (approval: HandoffApproved): Option.Option<Sha256> =>
  approval.findingsSha256

/**
 * A copy that keeps the contract: each finding the correction could
 * answer, answered when the copy has its section and left out otherwise,
 * and the owner's notes as the copy holds them.
 */
const contractCopy = (
  records: FindingRecords,
  round: number,
  answerable: Answerable,
  copy: CopyRead,
  reading: CopyReading,
): ContractCopy => {
  const showing: Showing = {
    records,
    reviewOpId: answerable.reviewOpId,
    round,
    sections: reading.sections,
  }
  const shown = Arr.map(answerable.findings, findingShown(showing))
  return new ContractCopy({
    path: copy.path,
    answered: Arr.filter(shown, isAnswered),
    leftOut: Arr.filter(shown, isLeftOut),
    notes: reading.notes,
  })
}

/**
 * A finding as shown: answered by the correction's round when one of the
 * copy's sections is headed by its heading, which the contract makes the
 * only one.
 */
const findingShown =
  (showing: Showing) =>
  (headed: HeadedFinding): ShownFinding => {
    const section = Arr.findFirst(showing.sections, isHeadedBy(headed.heading))
    return shownFinding(
      showing.records,
      showing.reviewOpId,
      headed.finding,
      section,
      Option.as(section, showing.round),
    )
  }

/** Whether `section` is headed by `heading`. */
const isHeadedBy =
  (heading: string) =>
  (section: CopySectionRead): boolean =>
    section.heading === heading

/** Whether the copy answered `finding`. */
const isAnswered = (finding: ShownFinding): boolean =>
  Option.isSome(finding.answeredBy)

/** Whether the copy left `finding` out. */
const isLeftOut = (finding: ShownFinding): boolean => !isAnswered(finding)

/**
 * Each path `link` changed that an answered finding of a contract copy
 * names, with those findings' ids; none for any other copy.
 */
const pathsAnswered = (
  link: AccountLink,
  copy: CopyShown,
): ReadonlyArray<PathFindings> =>
  Arr.filter(
    Arr.map(changedPaths(link), pathFindings(answeredOf(copy))),
    hasFindings,
  )

/** The findings a contract copy answered; none for any other copy. */
const answeredOf = (copy: CopyShown): ReadonlyArray<ShownFinding> =>
  Schema.is(ContractCopy)(copy) ? copy.answered : Arr.empty()

/** A path with the ids of the `answered` findings that name it. */
const pathFindings =
  (answered: ReadonlyArray<ShownFinding>) =>
  (path: string): PathFindings => ({
    path,
    findings: Arr.map(Arr.filter(answered, namesIt(path)), idOf),
  })

/** Whether a finding's path names `path`. */
const namesIt =
  (path: string) =>
  (finding: ShownFinding): boolean =>
    Option.exists(finding.path, (named) => namesPath(named, path))

/** A shown finding's qualified id. */
const idOf = (finding: ShownFinding): string => finding.qualifiedId

/** Whether any finding names the path. */
const hasFindings = (named: PathFindings): boolean =>
  Arr.isReadonlyArrayNonEmpty(named.findings)
