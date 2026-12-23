// The findings copy a `since-last` review briefs when a usable correction
// follows the last review on the current line (dogfood-23 owner ruling 18):
// the file that correction received, its published copy at
// `findingsCopyPath`, named by the hash the `HandoffApproved` of the
// correction's own batch I recorded (immediately before its `Intended`), read
// through the recorded-file reader, which refuses a missing, changed or
// non-UTF-8 copy. The review's observe step reads it before the snapshot
// (`sinceLastCopyChecked`), so such a copy stops the review before git stages
// anything (correction finding F4), and the brief takes the text that read
// verified, so the copy is read once (correction 2, finding F2). Apart from
// review-since.ts so each module stays short.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { HandoffApproved, Intended } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { Roles } from "../domain/roles.ts"
import { type ReviewScope, ReviewScopes } from "../domain/review-scope.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import { lineOf } from "../features/session-line.ts"
import { attemptOf, type SessionLine } from "../features/session-line-model.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { currentLine } from "../features/session-line-walk.ts"
import { usable } from "../features/step-outcome.ts"
import { findingsCopyPath } from "./findings-file.ts"
import { recordedText } from "./recorded-files.ts"
import type { SessionContext } from "./session-context.ts"

/**
 * A correction's findings copy as the observe step read and verified it:
 * the correction's op id and the copy's text.
 */
export interface CheckedCopy {
  readonly correctionOpId: OpId
  readonly text: string
}

/**
 * Before the snapshot, for a `since-last` review (dogfood-23 owner ruling
 * 18; correction finding F4): reads and verifies the findings copy the
 * usable correction after the last review on the current line received,
 * so that a missing, changed or non-UTF-8 copy stops the review before git
 * stages anything. Nothing to read for a whole-tree review, with no open
 * session or no usable review on the line (the rules refuse those), or
 * with no correction after the last review. Returns the copy read, which
 * the brief takes without reading the file again (correction 2, finding
 * F2).
 */
export const sinceLastCopyChecked = (
  context: SessionContext,
  scope: ReviewScope,
  fold: SessionFold,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Option.match(
    scope === ReviewScopes.SinceLast
      ? correctionToRead(fold, events)
      : Option.none(),
    {
      onNone: () => Effect.succeed(Option.none<CheckedCopy>()),
      onSome: ({ session, opId }) =>
        Effect.map(
          correctionFindings(context, session, events, opId),
          (text): Option.Option<CheckedCopy> =>
            Option.some({ correctionOpId: opId, text }),
        ),
    },
  )

/** The text of `copy` when it is correction `opId`'s. */
export const copyTextOf = (
  copy: Option.Option<CheckedCopy>,
  opId: OpId,
): Option.Option<string> =>
  Option.map(
    Option.filter(copy, (checked) => checked.correctionOpId === opId),
    (checked) => checked.text,
  )

/**
 * The usable correction after review `reviewOpId` on the current line, if
 * any: the last corrector attempt after it that finished usable.
 */
export const correctionAfter = (
  line: SessionLine,
  reviewOpId: OpId,
): Option.Option<OpId> => {
  const onLine = currentLine(line)
  const after = Option.match(Arr.findFirstIndex(onLine, isOp(reviewOpId)), {
    onNone: () => Arr.empty(),
    onSome: (index) => Arr.drop(onLine, index + 1),
  })
  return Arr.findLast(after, (opId) => isUsableCorrection(line, opId))
}

/** Whether an op id is `opId`. */
const isOp = (opId: OpId) => (other: OpId) => other === opId

/** Whether line attempt `opId` is a correction that finished usable. */
const isUsableCorrection = (line: SessionLine, opId: OpId): boolean =>
  Option.exists(
    attemptOf(line, opId),
    (attempt) =>
      attempt.role === Roles.Corrector &&
      Option.exists(attempt.outcome, (outcome) =>
        usable(Roles.Corrector, outcome),
      ),
  )

/**
 * The open session and the usable correction after its last review on the
 * current line, when there are both.
 */
const correctionToRead = (
  fold: SessionFold,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Option.flatMap(openSessionOf(fold.state), (session) =>
    Option.map(correctionOnLine(session, events), (opId) => ({
      session,
      opId,
    })),
  )

/** The usable correction after `session`'s last review on the line. */
const correctionOnLine = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<OpId> =>
  Option.flatten(
    Option.zipWith(session.lastReview, lineOf(events), (last, line) =>
      correctionAfter(line, last.opId),
    ),
  )

/**
 * The findings file correction `opId` received: the copy the
 * `HandoffApproved` right before its `Intended` names by hash, read and
 * verified.
 */
const correctionFindings = (
  context: SessionContext,
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
) =>
  Effect.gen(function* () {
    const approval = yield* Effect.fromOption(approvalOf(events, opId))
    const sha256 = yield* Effect.fromOption(approval.findingsSha256)
    const path = findingsCopyPath(
      context.settings.stateDir,
      session.opened.sessionId,
      approval.fromOpId,
      sha256,
    )
    return yield* recordedText(context, path, sha256)
  })

/**
 * The `HandoffApproved` of attempt `opId`'s own batch I: the event
 * immediately before its `Intended`, when it is one.
 */
const approvalOf = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): Option.Option<HandoffApproved> =>
  Option.flatMap(
    Arr.findFirstIndex(
      events,
      (event) => Schema.is(Intended)(event) && event.opId === opId,
    ),
    (index) =>
      Option.filter(Arr.get(events, index - 1), Schema.is(HandoffApproved)),
  )
