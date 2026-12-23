// What `tl account`'s justification reads across a session (dogfood-40b2
// ruling 3), apart from the correction copy's module so each stays short:
// what Program read for each correction, the qualified id of every finding
// the session's reviews recorded or reported (the ids a logged change's
// note may name), the paths present at open (prior work), and the paths a
// link changed. Pure and total.
import { Array as Arr, Option, Result, Schema } from "effect"
import { AccountRowKinds } from "../domain/account-vocabularies.ts"
import type {
  CopyReading,
  HandoffUnreadable,
} from "../domain/account-justification.ts"
import { AccountLink, type AccountRow } from "../domain/account.ts"
import { FindingsRecorded } from "../domain/events.ts"
import { type Finding, qualifiedFindingId } from "../domain/findings.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { type PathStep, pathSteps } from "./account-check.ts"
import type { CorrectionNeed } from "./account-corrections.ts"

/** A finding the corrected review recorded or reported, and its heading. */
export interface HeadedFinding {
  readonly finding: Finding
  readonly heading: string
}

/**
 * The findings a correction could answer: those review `reviewOpId`
 * recorded or, after a stopped review, reported, each with its heading.
 */
export interface Answerable {
  readonly reviewOpId: OpId
  readonly findings: ReadonlyArray<HeadedFinding>
}

/**
 * The copy with the approved digest, found at `path`: its text, and its
 * reading when it keeps the findings file contract (none: free-form).
 */
export interface CopyRead {
  readonly path: string
  readonly text: string
  readonly reading: Option.Option<CopyReading>
}

/**
 * What Program read for one correction: the findings it could answer, or
 * its stopped review's handoff unreadable, none when it has no approval;
 * and its copy, none when no file holds the approved digest.
 */
export interface CorrectionRead {
  readonly need: CorrectionNeed
  readonly answerable: Option.Option<
    Result.Result<Answerable, HandoffUnreadable>
  >
  readonly copy: Option.Option<CopyRead>
}

/**
 * The qualified id of every finding of the session's reviews: those each
 * review recorded and those each stopped review's handoff reported, once
 * each, in that order.
 */
export const knownIds = (
  events: ReadonlyArray<ProjectEvent>,
  reads: ReadonlyArray<CorrectionRead>,
): ReadonlyArray<string> =>
  Arr.dedupe([
    ...Arr.flatMap(Arr.filter(events, Schema.is(FindingsRecorded)), idsOf),
    ...Arr.flatMap(reads, answerableIds),
  ])

/** The paths the session found present at open: prior work (ruling 3). */
export const priorWorkOf = (
  rows: ReadonlyArray<AccountRow>,
): ReadonlyArray<string> =>
  Arr.dedupe(Arr.flatMap(Arr.filter(rows, isPresentAtOpen), changedPaths))

/**
 * Each path a row's link changed, both of a rename's, once each, in git's
 * order; none for an exclude-rules row.
 */
export const changedPaths = (row: AccountRow): ReadonlyArray<string> =>
  Schema.is(AccountLink)(row)
    ? Arr.dedupe(Arr.map(Arr.flatMap(row.transitions, pathSteps), stepPath))
    : Arr.empty()

/** Whether `row` is the link from the base to the tree kept at open. */
const isPresentAtOpen = (row: AccountRow): boolean =>
  row.kind === AccountRowKinds.PresentAtOpen

/** A step's path. */
const stepPath = (step: PathStep): string => step.path

/** The qualified ids of the findings a review recorded. */
const idsOf = (recorded: FindingsRecorded): ReadonlyArray<string> =>
  Arr.map(recorded.findings, qualifiedOf(recorded.reviewOpId))

/** The qualified ids of the findings a correction could answer. */
const answerableIds = (read: CorrectionRead): ReadonlyArray<string> =>
  Arr.flatMap(
    Option.toArray(Option.flatMap(read.answerable, Result.getSuccess)),
    headedIds,
  )

/** The qualified ids of answerable findings. */
const headedIds = (answerable: Answerable): ReadonlyArray<string> =>
  Arr.map(
    Arr.map(answerable.findings, findingOf),
    qualifiedOf(answerable.reviewOpId),
  )

/** A headed finding's finding. */
const findingOf = (headed: HeadedFinding): Finding => headed.finding

/** A finding of review `reviewOpId` by its qualified id. */
const qualifiedOf =
  (reviewOpId: OpId) =>
  (finding: Finding): string =>
    qualifiedFindingId(reviewOpId, finding.id)
