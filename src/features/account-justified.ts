// What justified each row of `tl account` (dogfood-40b2 rulings 1 to 3),
// from the session's records and what Program read for each correction:
// for an implementer, the task and the work present at open; for a
// correction, its copy (account-correction-copy.ts), from what Program read
// for it (account-known.ts); for a logged change, its note, the findings
// it names and those it settles (dogfood-56); for a back-up, its note. A
// missing copy, an unreadable handoff or a candidate that could not be
// read leaves the account incomplete; a free-form copy and a row nothing
// justifies do not. Pure and total.
import { Array as Arr, Match, Option, Schema } from "effect"
import {
  type AccountRowKind,
  AccountRowKinds,
} from "../domain/account-vocabularies.ts"
import {
  type CandidateUnreadable,
  BackUpJustified,
  ChangeJustified,
  CopyMissing,
  type CopyShown,
  CorrectionJustified,
  HandoffUnreadable,
  NotJustified,
  type RowJustification,
  TaskJustified,
} from "../domain/account-justification.ts"
import {
  type Account,
  AccountLink,
  type AccountRow,
} from "../domain/account.ts"
import { ChangeRecorded } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import {
  correctionJustified,
  unchangedJustified,
} from "./account-correction-copy.ts"
import {
  type FindingRecords,
  findingRecordsOf,
  namedIds,
} from "./account-finding-shown.ts"
import { type CorrectionRead, knownIds, priorWorkOf } from "./account-known.ts"
import { namedFindings } from "./account-named-findings.ts"
import { changeSettles } from "./account-change-settles.ts"
import { spanSettlements } from "./span-settlements.ts"
import { accountWith } from "./account-rebuilt.ts"
import type { SessionSpan } from "./account-session.ts"

/**
 * Everything a justification is built from: the session's span, what
 * Program read for each correction, and the candidates it could not read.
 */
export interface Justifying {
  readonly span: SessionSpan
  readonly corrections: ReadonlyArray<CorrectionRead>
  readonly problems: ReadonlyArray<CandidateUnreadable>
}

/** What a row's justification is made from. */
interface JustifyContext {
  readonly justifying: Justifying
  readonly events: ReadonlyArray<ProjectEvent>
  readonly records: FindingRecords
  readonly known: ReadonlyArray<string>
  readonly priorWork: ReadonlyArray<string>
}

/** How a link of one kind is justified. */
type Justifier = (
  context: JustifyContext,
  link: AccountLink,
) => RowJustification

/**
 * `account` with what justified each of its rows, in row order, and the
 * candidates that could not be read; complete only when it was, no
 * candidate failed, and no correction's copy is missing or its handoff
 * unreadable (see the module comment).
 */
export const justifiedAccount = (
  account: Account,
  justifying: Justifying,
): Account => {
  const context = contextOf(account, justifying)
  const justifications = Arr.map(account.rows, rowJustified(context))
  const unchanged = Arr.map(
    Arr.filter(justifying.corrections, hasNoRow(account.rows)),
    (read) => unchangedJustified(context.records, read),
  )
  return accountWith(account, {
    justifications,
    copyProblems: justifying.problems,
    unchangedCorrections: unchanged,
    namedFindings: namedFindings(
      context.records,
      context.events,
      justifying.corrections,
      [...justifications, ...unchanged],
    ),
    complete:
      account.complete &&
      Arr.isReadonlyArrayEmpty(justifying.problems) &&
      Arr.every([...justifications, ...unchanged], isSettled),
  })
}

/**
 * Whether correction `read` has no row among `rows`: it changed no path,
 * so the account left its link out (review mxnbusg2-bevhyn F3).
 */
const hasNoRow =
  (rows: ReadonlyArray<AccountRow>) =>
  (read: CorrectionRead): boolean =>
    !Arr.some(
      rows,
      (row) =>
        Schema.is(AccountLink)(row) &&
        row.kind === AccountRowKinds.Correction &&
        Option.contains(row.opId, read.need.opId),
    )

/**
 * Whether a justification leaves the account complete: anything but a
 * correction whose copy is missing or whose handoff is unreadable.
 */
export const isSettled = (justification: RowJustification): boolean =>
  !Schema.is(CorrectionJustified)(justification) ||
  copySettled(justification.copy)

/**
 * Whether a copy leaves the account complete: it is neither missing nor
 * its handoff unreadable.
 */
const copySettled = (copy: CopyShown): boolean =>
  !Schema.is(CopyMissing)(copy) && !Schema.is(HandoffUnreadable)(copy)

/** The context of `account`'s justification. */
const contextOf = (
  account: Account,
  justifying: Justifying,
): JustifyContext => {
  const events = Arr.map(justifying.span.events, eventOf)
  return {
    justifying,
    events,
    records: findingRecordsOf(events, spanSettlements(justifying.span)),
    known: knownIds(events, justifying.corrections),
    priorWork: priorWorkOf(account.rows),
  }
}

/** A logged event's event. */
const eventOf = (entry: { readonly event: ProjectEvent }): ProjectEvent =>
  entry.event

/** A row's justification: a link's by its kind; none for an exclude row. */
const rowJustified =
  (context: JustifyContext) =>
  (row: AccountRow): RowJustification =>
    Match.valueTags(row, {
      AccountLink: (link) => justifiers[link.kind](context, link),
      ExcludeRulesChanged: () => new NotJustified(),
    })

/** An implementer's row: the task by path and digest, and prior work. */
const taskJustified: Justifier = (context) =>
  new TaskJustified({
    taskPath: context.justifying.span.opened.taskPath,
    taskSha256: context.justifying.span.opened.taskSha256,
    priorWork: context.priorWork,
  })

/** A correction's row (account-correction-copy.ts). */
const correctionRow: Justifier = (context, link) =>
  correctionJustified(context.records, context.justifying.corrections, link)

/**
 * A logged change's row: the note of its own record, the one at the row's
 * log position (owner ruling R11), the findings it names, and since
 * dogfood-56 (ruling 13) each finding it was logged as settling, with the
 * evidence, from the events, whatever the settlement's state.
 */
const changeRow: Justifier = (context, link) =>
  Option.match(changeAt(context.justifying.span, link), {
    onNone: () => new NotJustified(),
    onSome: (change) =>
      new ChangeJustified({
        note: change.note,
        named: namedIds(change.note, context.known),
        ...changeSettles(context.events, change),
      }),
  })

/** A row nothing recorded justifies (ruling 3). */
const notJustified: Justifier = () => new NotJustified()

/** A restore's owner's note carries no finding attribution. */
const backUpRow: Justifier = (_, link) =>
  Option.match(Option.fromUndefinedOr(link.backUp), {
    onNone: () => new NotJustified(),
    onSome: (backUp) => new BackUpJustified({ note: backUp.note }),
  })

/** How each kind of link is justified. */
const justifiers: Readonly<Record<AccountRowKind, Justifier>> = {
  [AccountRowKinds.PresentAtOpen]: notJustified,
  [AccountRowKinds.Implementer]: taskJustified,
  [AccountRowKinds.Correction]: correctionRow,
  [AccountRowKinds.Review]: notJustified,
  [AccountRowKinds.Change]: changeRow,
  [AccountRowKinds.BackUp]: backUpRow,
  [AccountRowKinds.Unlogged]: notJustified,
  [AccountRowKinds.ExcludeRules]: notJustified,
}

/**
 * The change `link`'s row shows: the record of its operation logged at its
 * position, never another record of that operation.
 */
const changeAt = (
  span: SessionSpan,
  link: AccountLink,
): Option.Option<ChangeRecorded> =>
  Arr.findFirst(span.events, (entry) =>
    entry.position === link.position &&
    Schema.is(ChangeRecorded)(entry.event) &&
    Option.contains(link.opId, entry.event.opId)
      ? Option.some(entry.event)
      : Option.none(),
  )
