// The finding ledger's property (dogfood-53, fact 9), apart from its test:
// the ledger of a generated history (finding-ledger-history.ts), with the
// reads it takes for it (each handoff read intact as the history holds it,
// every correction's copy answering all of its review's findings); and an
// oracle, written apart from src/features/finding-ledger-set.ts in another
// style, that takes from the history alone, its log and its handoffs, the
// qualified id of every finding the ledger must list, in order.
import { expect } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
import {
  type LedgerEntry,
  LedgerFinding,
} from "../../src/domain/account-ledger.ts"
import {
  Finished,
  FindingsRecorded,
  ReportRecorded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  type CorrectionNeed,
  reviewOf,
} from "../../src/features/account-corrections.ts"
import type { CorrectionRead } from "../../src/features/account-known.ts"
import { selectSession } from "../../src/features/account-session.ts"
import { findingLedger } from "../../src/features/finding-ledger.ts"
import { ledgerNeeds } from "../../src/features/finding-ledger-corrections.ts"
import { spanLine } from "../../src/features/finding-ledger-line.ts"
import { spanSettlements } from "../../src/features/span-settlements.ts"
import {
  type HandoffContent,
  type LedgerReview,
  ledgerReviews,
  needsHandoff,
  type ReviewRead,
  reviewFindingsOf,
} from "../../src/features/finding-ledger-set.ts"
import { logOf } from "./account-fixtures.ts"
import {
  type Handoff,
  type History,
  taskReviewOp,
} from "./finding-ledger-history.ts"

/** A generated history and its ledger. */
export interface LedgerRun extends History {
  readonly entries: ReadonlyArray<LedgerEntry>
}

const isRecord = Schema.is(FindingsRecorded)
const isReport = Schema.is(ReportRecorded)
const isFinish = Schema.is(Finished)

/** The outcomes after which a review is usable, as the oracle reads them. */
const usableOutcomes = [Schema.is(Success), Schema.is(ChangesRequested)]

/** The ledger of `history`, with the reads described in the module. */
export const ledgerOf = (history: History): LedgerRun => {
  const logged = logOf(history.events)
  const selected = selectSession(logged, Option.none(), "/state/log")
  const span = Result.getOrElse(selected, () =>
    expect.unreachable("the history has no session"),
  )
  const spanEvents = span.events.map((entry) => entry.event)
  const reviews = Arr.map(ledgerReviews(spanEvents), readFrom(history))
  const sets = Arr.map(reviews, reviewFindingsOf)
  const entries = findingLedger({
    events: spanEvents,
    line: spanLine(span),
    reviews,
    corrections: Arr.map(ledgerNeeds(span, sets), answeringAll),
    settlements: spanSettlements(span),
  })
  return { ...history, entries }
}

/** A review with its handoff read intact, as `history` holds it. */
const readFrom =
  (history: History) =>
  (review: LedgerReview): ReviewRead => ({
    review,
    handoff: needsHandoff(review)
      ? Option.some(
          Result.succeed(contentOf(history.handoffs.get(review.opId))),
        )
      : Option.none(),
  })

/** A handoff's content as the ledger reads it; none gives no block. */
const contentOf = (handoff: Handoff | undefined): HandoffContent =>
  handoff === undefined
    ? {
        marked: false,
        block: Result.fail("absent"),
        lastBlock: Result.fail("absent"),
      }
    : {
        marked: handoff.marked,
        block: Result.succeed(handoff.findings),
        lastBlock: Result.succeed(handoff.findings),
      }

/** A finding of `reviewOpId` with the heading its draft gives it. */
const headedOf = (reviewOpId: string) => (finding: Finding) => ({
  finding,
  heading: `## ${reviewOpId}:${finding.id} (${finding.severity})`,
})

/** A correction whose copy answers every finding of its review. */
const answeringAll = (need: CorrectionNeed): CorrectionRead => {
  const reviewOpId = Option.getOrElse(reviewOf(need), () =>
    expect.unreachable("a ledger correction names its review"),
  )
  const findings = Arr.map(
    Option.getOrElse(need.recorded, () => []),
    headedOf(reviewOpId),
  )
  const sections = findings.map((headed) => ({
    heading: headed.heading,
    fileLine: Option.none<string>(),
  }))
  return {
    need,
    answerable: Option.some(Result.succeed({ reviewOpId, findings })),
    copy: Option.some({
      path: "/state/copy.findings.md",
      text: "",
      reading: Option.some({ sections, notes: Option.none() }),
    }),
  }
}

/**
 * The oracle: every reviewer's report in log order, each review once at
 * its first report; for each, the findings of its last record, scanning
 * back from the end; with no record, those of its handoff when the review
 * finished usable or the handoff is marked, else none; each finding as
 * `<review>:<id>`, in the reviewer's order.
 */
export const oracleIds = (history: History): ReadonlyArray<string> => {
  const seen = new Set<string>()
  const ids: Array<string> = []
  for (const event of history.events) {
    if (!isReport(event) || event.role !== Roles.Reviewer) continue
    if (seen.has(event.opId)) continue
    seen.add(event.opId)
    const findings =
      lastRecord(history.events, event.opId) ??
      handoffFindings(history, event.opId)
    ids.push(...findings.map((finding) => `${event.opId}:${finding.id}`))
  }
  return ids
}

/** The findings of review `opId`'s last record, scanning back; or none. */
const lastRecord = (
  events: ReadonlyArray<ProjectEvent>,
  opId: string,
): ReadonlyArray<Finding> | undefined => {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const candidate = events[i]
    if (candidate !== undefined && isRecord(candidate)) {
      if (candidate.reviewOpId === opId) return candidate.findings
    }
  }
  return undefined
}

/** The findings review `opId`'s handoff reports, as the oracle reads it. */
const handoffFindings = (
  history: History,
  opId: string,
): ReadonlyArray<Finding> => {
  const handoff = history.handoffs.get(opId)
  if (handoff === undefined) return []
  return handoff.marked || finishedUsable(history.events, opId)
    ? handoff.findings
    : []
}

/** Whether review `opId`'s first finish is usable. */
const finishedUsable = (
  events: ReadonlyArray<ProjectEvent>,
  opId: string,
): boolean => {
  const finish = events.filter(isFinish).find((each) => each.opId === opId)
  return finish !== undefined && usableOutcomes.some((is) => is(finish.outcome))
}

/** The ledger's findings. */
export const findingsOf = (entries: ReadonlyArray<LedgerEntry>) =>
  Arr.filter(entries, Schema.is(LedgerFinding))

/** The qualified ids of the ledger's findings, in its order. */
export const ledgerIds = (
  entries: ReadonlyArray<LedgerEntry>,
): ReadonlyArray<string> =>
  findingsOf(entries).map((finding) => finding.qualifiedId)

/** Whether the task review's findings appear in the ledger. */
export const listsTaskReview = (entries: ReadonlyArray<LedgerEntry>) =>
  ledgerIds(entries).some((id) => id.startsWith(`${taskReviewOp}:`))
