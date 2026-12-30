// Which overrule a command is (dogfood-55; design 41a, "Overrule, of any
// finding"): one of the awaited review's recorded findings, judged and
// recorded as before with `FindingOverruled`; or any other finding the
// open session's ledger lists, recorded with `FindingOverruledElsewhere`,
// which changes what the ledger says and nothing about which commands may
// run (ruling 5), except that two rules read it through the ledger: this
// one does not overrule the finding elsewhere again, and step 2 of `change
// --settles` refuses to settle it (dogfood-56 ruling 7). The rule judges
// the second with what Program read of the ledger, passed in as a fact
// (ruling 10). Pure and total.
import { Array as Arr, Data, Match, Option, Schema } from "effect"
import {
  type LedgerEntry,
  LedgerFinding,
  LedgerOverruled,
  LedgerUnreadable,
} from "../domain/account-ledger.ts"
import type { OpId } from "../domain/ids.ts"
import type { Overrule } from "../domain/session-commands.ts"
import {
  AwaitingHandoff,
  type OpenSession,
  type SessionState,
} from "../domain/session-state.ts"
import type { Refusal } from "./command-refusals.ts"
import {
  FindingNotListed,
  FindingOverruledAlready,
  FindingsUnreadable,
} from "./command-refusals-rulings.ts"
import { recordedFindings } from "./rulings.ts"
import {
  awaitsCorrection,
  openSessionOf,
  openWithoutIncomplete,
} from "./session-phases.ts"

/**
 * An overrule of finding `findingId` of review `reviewOpId`, the review
 * whose correction the session awaits, among its recorded findings: it
 * appends `FindingOverruled`, as `overrule` always did.
 */
export class OverruleAwaited extends Data.TaggedClass("OverruleAwaited")<{
  readonly session: OpenSession
  readonly reviewOpId: OpId
  readonly findingId: string
}> {}

/**
 * An overrule of finding `findingId` of review `reviewOpId` outside the
 * awaited review's recorded findings: it appends
 * `FindingOverruledElsewhere`.
 */
export class OverruleElsewhere extends Data.TaggedClass("OverruleElsewhere")<{
  readonly session: OpenSession
  readonly reviewOpId: OpId
  readonly findingId: string
}> {}

/** An overrule the state allows; see the members. */
export type OverruleKind = OverruleAwaited | OverruleElsewhere

/**
 * Which overrule `overrule` is in `state`, by the input domain; none
 * where the state refuses it. A bare id names a finding of the review
 * whose correction is awaited (`awaitsCorrection`), and nothing outside
 * one. A qualified id naming that review, when it recorded its findings,
 * is judged as the bare id is; any other qualified id is an overrule
 * elsewhere, in any open session with no incomplete attempt, as `ruling
 * add` runs. A review awaited from before `FindingsRecorded` has no
 * record, so its findings take the new event too.
 */
export const overruleKindOf = (
  state: SessionState,
  overrule: Overrule,
): Option.Option<OverruleKind> =>
  Option.flatMap(openSessionOf(state), (session) =>
    Option.match(overrule.reviewOpId, {
      onNone: () => awaitedKind(state, session, overrule.findingId),
      onSome: (named) =>
        Option.orElse(
          Option.filter(
            awaitedKind(state, session, overrule.findingId),
            (kind) => recordedHere(kind, named),
          ),
          () => elsewhereKind(state, session, named, overrule.findingId),
        ),
    }),
  )

/**
 * Whether the state allows `overrule` at all; the state rule refuses it
 * with `WrongState` otherwise, and the finding is not looked up.
 */
export const overruleAllowedIn =
  (overrule: Overrule) =>
  (state: SessionState): boolean =>
    Option.isSome(overruleKindOf(state, overrule))

/**
 * The review whose ledger entries `overrule` needs read in `state`: the
 * one it names when it is an overrule elsewhere; none otherwise, where
 * nothing is read.
 */
export const ledgerReviewOf = (
  state: SessionState,
  overrule: Overrule,
): Option.Option<OpId> =>
  Option.flatMap(overruleKindOf(state, overrule), (kind) =>
    Match.valueTags(kind, {
      OverruleAwaited: () => Option.none<OpId>(),
      OverruleElsewhere: (elsewhere) => Option.some(elsewhere.reviewOpId),
    }),
  )

/**
 * Why an overrule elsewhere of finding `findingId` of `reviewOpId` is
 * refused, by `ledger`'s entries (ruling 9), the first that applies
 * alone: the review's findings cannot be read; the ledger does not list
 * the finding; it is overruled already, of either kind (ruling 6). None
 * when it may be overruled.
 */
export const elsewhereRefusals = (
  ledger: ReadonlyArray<LedgerEntry>,
  reviewOpId: OpId,
  findingId: string,
): ReadonlyArray<Refusal> =>
  Option.match(unreadableOf(ledger, reviewOpId), {
    onSome: (unreadable) => [
      new FindingsUnreadable({
        reviewOpId,
        findingId,
        reason: unreadable.reason,
      }),
    ],
    onNone: () =>
      Option.match(listedOf(ledger, reviewOpId, findingId), {
        onNone: () => [new FindingNotListed({ reviewOpId, findingId })],
        onSome: (listed) =>
          Schema.is(LedgerOverruled)(listed.disposition)
            ? [new FindingOverruledAlready({ findingId })]
            : Arr.empty(),
      }),
  })

/**
 * The overrule of the awaited review's finding, while a review that asked
 * for changes awaits its handoff (`awaitsCorrection`).
 */
const awaitedKind = (
  state: SessionState,
  session: OpenSession,
  findingId: string,
): Option.Option<OverruleKind> =>
  Schema.is(AwaitingHandoff)(state) && awaitsCorrection(state)
    ? Option.some(
        new OverruleAwaited({ session, reviewOpId: state.opId, findingId }),
      )
    : Option.none()

/**
 * Whether the awaited overrule `kind` covers a qualified id naming
 * `named`: it names the awaited review, which recorded its findings.
 */
const recordedHere = (kind: OverruleKind, named: OpId): boolean =>
  kind.reviewOpId === named &&
  Option.isSome(recordedFindings(kind.session, named))

/** An overrule elsewhere of `named`'s finding, where the state allows one. */
const elsewhereKind = (
  state: SessionState,
  session: OpenSession,
  reviewOpId: OpId,
  findingId: string,
): Option.Option<OverruleKind> =>
  openWithoutIncomplete(state)
    ? Option.some(new OverruleElsewhere({ session, reviewOpId, findingId }))
    : Option.none()

/** The entry saying `ledger` cannot read review `reviewOpId`, if any. */
const unreadableOf = (
  ledger: ReadonlyArray<LedgerEntry>,
  reviewOpId: OpId,
): Option.Option<LedgerUnreadable> =>
  Arr.findFirst(
    Arr.filter(ledger, Schema.is(LedgerUnreadable)),
    (entry) => entry.reviewOpId === reviewOpId,
  )

/**
 * The first entry of `ledger` for finding `findingId` of `reviewOpId`; a
 * record listing one id twice gives both the same disposition.
 */
const listedOf = (
  ledger: ReadonlyArray<LedgerEntry>,
  reviewOpId: OpId,
  findingId: string,
): Option.Option<LedgerFinding> =>
  Arr.findFirst(
    Arr.filter(ledger, Schema.is(LedgerFinding)),
    (entry) => entry.reviewOpId === reviewOpId && entry.findingId === findingId,
  )
