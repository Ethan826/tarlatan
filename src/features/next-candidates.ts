// The candidates `next` may offer from the open session's state: which
// step-ended, overrule and back-up commands it can name, apart from how
// the verdict is chosen among them.
import { Array as Arr, Option, Schema } from "effect"
import {
  type LedgerEntry,
  LedgerFinding,
  LedgerOpen,
  LedgerSuperseded,
} from "../domain/account-ledger.ts"
import { BackUpRequested } from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import { copyableArgument } from "../domain/printable.ts"
import { NoIncompleteAttempt, placeholderFindingId } from "../domain/next.ts"
import { Roles } from "../domain/roles.ts"
import { type SessionCommand, StepEnded } from "../domain/session.ts"
import {
  BackUp,
  type BackUpTarget,
  BackUpToOpen,
  Overrule,
} from "../domain/session-commands.ts"
import {
  AwaitingHandoff,
  type OpenSession,
  SessionState,
} from "../domain/session-state.ts"
import { isOverruled, recordedFindings } from "./rulings.ts"
import {
  awaitsCorrection,
  incompleteOf,
  openSessionOf,
} from "./session-phases.ts"
import { attemptOf, type SessionLine } from "./session-line-model.ts"
import { currentLine } from "./session-line-walk.ts"

/**
 * One command `next` lists: a command to judge, or the `step-ended` line
 * with no incomplete attempt, which is not judged.
 */
export type NextCandidate = SessionCommand | NoIncompleteAttempt

/** The last review on the current line of `line`, if any. */
export const lastReviewOnLine = (line: SessionLine): Option.Option<OpId> =>
  Arr.findLast(currentLine(line), (opId) =>
    Option.exists(
      attemptOf(line, opId),
      (attempt) => attempt.role === Roles.Reviewer,
    ),
  )

/**
 * `step-ended` for each incomplete attempt with its grant; the line with none
 * when there is none.
 */
export const stepEndedCandidates = (
  state: SessionState,
): ReadonlyArray<NextCandidate> =>
  Arr.match(incompleteOf(state), {
    onEmpty: (): ReadonlyArray<NextCandidate> => [new NoIncompleteAttempt()],
    onNonEmpty: (incomplete) =>
      Arr.map(
        incomplete,
        (attempt) =>
          new StepEnded({
            opId: attempt.intent.opId,
            grantId: attempt.intent.grantId,
          }),
      ),
  })

/**
 * `overrule` as `next` judges it (owner ruling 3, the owner's rulings R7
 * and R8; dogfood-55 ruling 2). While a review that asked for changes
 * awaits its handoff (`awaitsCorrection`): of its recorded findings whose
 * id is made only of A-Z a-z 0-9 . _ - (`copyableArgument`), the first
 * not overruled, else the first. With none awaited: the first finding of
 * `ledger` that is open or superseded and whose id may be offered so.
 * Either is qualified by its review's op; the literal placeholder
 * `<findingId>`, bare, when there is no such finding. Any other id is
 * never offered as an argument, since a shell, an encoding or the escaped
 * form could turn it into a different id.
 */
export const overruleTarget = (
  state: SessionState,
  ledger: ReadonlyArray<LedgerEntry>,
): Overrule =>
  Option.getOrElse(
    Schema.is(AwaitingHandoff)(state) && awaitsCorrection(state)
      ? Option.map(firstFindingId(state.session, state.opId), (findingId) =>
          qualified(state.opId, findingId),
        )
      : Option.map(firstOpenListed(ledger), (entry) =>
          qualified(entry.reviewOpId, entry.findingId),
        ),
    () =>
      new Overrule({
        findingId: placeholderFindingId,
        reviewOpId: Option.none(),
      }),
  )

/**
 * `back-up` as `next` judges it (owner ruling 3): the held back-up's
 * target and `keepCount` while one holds the session; otherwise each of
 * the session's back-up targets, the open first, with `keepCount` false;
 * the open alone with no session open.
 */
export const backUpCandidates = (state: SessionState): ReadonlyArray<BackUp> =>
  Option.match(openSessionOf(state), {
    onNone: () => [plainBackUp(new BackUpToOpen())],
    onSome: (session) =>
      Option.match(
        Option.filter(
          Option.map(session.heldRestore, (held) => held.request),
          Schema.is(BackUpRequested),
        ),
        {
          onNone: () => Arr.map(session.backUpTargets, plainBackUp),
          onSome: (request) => [
            new BackUp({
              target: request.target,
              keepCount: request.keepCount,
            }),
          ],
        },
      ),
  })

/**
 * Of review `reviewOpId`'s findings whose id may be offered as an
 * argument, the first not overruled, else the first; none with no such
 * finding.
 */
const firstFindingId = (
  session: OpenSession,
  reviewOpId: OpId,
): Option.Option<string> =>
  Option.flatMap(
    Option.map(recordedFindings(session, reviewOpId), offerable),
    (findings) =>
      Option.orElse(
        Arr.findFirst(
          findings,
          (finding) => !isOverruled(session, reviewOpId, finding.id),
        ),
        () => Arr.head(findings),
      ).pipe(Option.map((finding) => finding.id)),
  )

/** `overrule` of finding `findingId` of review `reviewOpId`, qualified. */
const qualified = (reviewOpId: OpId, findingId: string): Overrule =>
  new Overrule({ findingId, reviewOpId: Option.some(reviewOpId) })

/**
 * The first finding of `ledger` that is open or superseded and whose id
 * `next` may offer as an argument (dogfood-55 ruling 2); none otherwise.
 * The search goes on past a finding whose id may not be offered.
 */
const firstOpenListed = (
  ledger: ReadonlyArray<LedgerEntry>,
): Option.Option<LedgerFinding> =>
  Arr.findFirst(Arr.filter(ledger, Schema.is(LedgerFinding)), isOfferedOpen)

/** Whether `entry` is open or superseded, with an id `next` may offer. */
const isOfferedOpen = (entry: LedgerFinding): boolean =>
  copyableArgument(entry.findingId) &&
  (Schema.is(LedgerOpen)(entry.disposition) ||
    Schema.is(LedgerSuperseded)(entry.disposition))

/**
 * The findings whose id `next` may offer as an `overrule` argument
 * (`copyableArgument`).
 */
const offerable = <F extends { readonly id: string }>(
  findings: ReadonlyArray<F>,
): ReadonlyArray<F> =>
  Arr.filter(findings, (finding) => copyableArgument(finding.id))

/** A back-up to `target` with `keepCount` false. */
const plainBackUp = (target: BackUpTarget): BackUp =>
  new BackUp({ target, keepCount: false })
