// The corrections that can answer a finding in the finding ledger
// (dogfood-53, ruling 1): each usable correction on the current line, in
// line order, with the review its approval names, what its copy answered
// (none when the copy cannot say), and the first usable review after it on
// that line, the first to see the answer. A correction off the line, one
// unfinished, withdrawn or unusable, and one with no approval answer
// nothing; nor does a review that is not usable see anything. Also the
// session's line at the end of its span. Pure and total.
import { Array as Arr, Option } from "effect"
import type { CitedCorrection } from "../domain/account-ledger.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { type Role, Roles } from "../domain/roles.ts"
import { reviewOf } from "./account-corrections.ts"
import type { FindingRecords } from "./account-finding-shown.ts"
import type { CorrectionRead } from "./account-known.ts"
import type { SessionSpan } from "./account-session.ts"
import { answeredIds } from "./finding-ledger-corrections.ts"
import { openLine, stepLine } from "./session-line.ts"
import {
  type LineAttempt,
  type SessionLine,
  attemptOf,
} from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"
import { usable } from "./step-outcome.ts"

/**
 * A usable correction on the current line: which it is, the review it
 * corrects, the qualified ids its copy answered (none when the copy cannot
 * say), and the first usable review after it on the line.
 */
export interface LineAnswer {
  readonly cited: CitedCorrection
  readonly reviewOpId: OpId
  readonly answered: Option.Option<ReadonlyArray<string>>
  readonly seenBy: Option.Option<OpId>
}

/**
 * The session's line at the end of `span` (input domain), also where the
 * walk of the trees stops earlier.
 */
export const spanLine = (span: SessionSpan): SessionLine =>
  Arr.reduce(Arr.map(span.events, eventOf), openLine(span.opened), stepLine)

/**
 * Each usable correction on `line`'s current line that `corrections`
 * holds a read of, in line order (see the module comment).
 */
export const lineAnswers = (
  line: SessionLine,
  corrections: ReadonlyArray<CorrectionRead>,
  records: FindingRecords,
): ReadonlyArray<LineAnswer> => {
  const current = currentLine(line)
  return Arr.getSomes(
    Arr.map(current, (opId, index) =>
      Option.flatMap(usableRead(line, corrections, opId), (read) =>
        Option.map(reviewOf(read.need), (reviewOpId) => ({
          cited: { opId, round: read.need.round },
          reviewOpId,
          answered: answeredIds(records, read),
          seenBy: firstUsableReview(line, Arr.drop(current, index + 1)),
        })),
      ),
    ),
  )
}

/** The read of correction `opId` when it is a usable correction. */
const usableRead = (
  line: SessionLine,
  corrections: ReadonlyArray<CorrectionRead>,
  opId: OpId,
): Option.Option<CorrectionRead> =>
  Option.flatMap(
    Option.filter(attemptOf(line, opId), isUsableAs(Roles.Corrector)),
    () => Arr.findFirst(corrections, (read) => read.need.opId === opId),
  )

/** The first usable review among `later`, attempts of `line`. */
const firstUsableReview = (
  line: SessionLine,
  later: ReadonlyArray<OpId>,
): Option.Option<OpId> =>
  Arr.findFirst(later, (opId) =>
    Option.exists(attemptOf(line, opId), isUsableAs(Roles.Reviewer)),
  )

/** Whether an attempt is of `role` and finished usable. */
const isUsableAs =
  (role: Role) =>
  (attempt: LineAttempt): boolean =>
    attempt.role === role &&
    Option.exists(attempt.outcome, (outcome) => usable(role, outcome))

/** A logged event's event. */
const eventOf = (entry: { readonly event: ProjectEvent }): ProjectEvent =>
  entry.event
