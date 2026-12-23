// The account of one session (dogfood-40b1 rulings 2, 3 and 7), from its
// walk and the git reads Program made for it: each link with its paths,
// in log order, an empty link left out except a back-up; the first read that
// failed, or a gitlink that changed, stops the account there, before any
// later stop of the walk; then the self-check, run only when nothing
// stopped. Pure and total.
import { Array as Arr, Option, Result, Schema, Struct } from "effect"
import {
  AccountRowKinds,
  SelfCheckResults,
} from "../domain/account-vocabularies.ts"
import {
  Account,
  accountBlindSpots,
  AccountLink,
  type AccountRow,
  AtEvent,
  AtSelfCheck,
  type LinkReadFailed,
  type PathTransition,
  Unsupported,
} from "../domain/account.ts"
import { type SelfCheck, pathHistories, selfCheck } from "./account-check.ts"
import type { SessionSpan } from "./account-session.ts"
import { shownTransitions } from "./account-transitions.ts"
import type { Walk } from "./account-walk.ts"

/** What git gave for one link: its changes, or why it gave none. */
export type LinkRead = Result.Result<
  ReadonlyArray<PathTransition>,
  LinkReadFailed
>

/**
 * A row of the walk and the read of its link; an exclude row's read is no
 * change, and no git command is run for it.
 */
export interface RowRead {
  readonly row: AccountRow
  readonly read: LinkRead
}

/**
 * Everything the account is built from: the session's span, its walk, the
 * read of each of the walk's rows in order, and the read from the base to
 * the final tree, none when the walk reached no final tree.
 */
export interface AccountInput {
  readonly span: SessionSpan
  readonly walk: Walk
  readonly reads: ReadonlyArray<RowRead>
  readonly baseToFinal: Option.Option<LinkRead>
}

/**
 * Whether `read` stops the account: it failed, or it shows a gitlink that
 * changed. Program reads no further link after one (review mxml0ey0-tof2hb
 * F2).
 */
export const readStops = (read: LinkRead): boolean =>
  Result.isFailure(Result.flatMap(read, shownTransitions))

/** The rows read so far, and the row that stopped them. */
interface RowsRead {
  readonly rows: ReadonlyArray<AccountRow>
  readonly stop: Option.Option<Unsupported>
}

/** The self-check and the stop its own read made, if it failed. */
interface Checked extends SelfCheck {
  readonly stop: Option.Option<Unsupported>
}

/** No row read yet. */
const noRows: RowsRead = { rows: Arr.empty(), stop: Option.none() }

/** The self-check not run, and no stop of its own. */
const notRun: Checked = {
  result: SelfCheckResults.NotRun,
  mismatches: Arr.empty(),
  stop: Option.none(),
}

/**
 * The account (see the module comment). It is complete only when nothing
 * stopped and the self-check passed; the final tree is known only when
 * the walk and every link's read went through.
 */
export const accountOf = (input: AccountInput): Account => {
  const read = Arr.reduce(input.reads, noRows, rowStep)
  const stop = Option.orElse(read.stop, () => input.walk.stop)
  const checked = Option.isSome(stop)
    ? notRun
    : checkedOf(read.rows, input.baseToFinal)
  const finalStop = Option.orElse(stop, () => checked.stop)
  return new Account({
    sessionId: input.span.opened.sessionId,
    sessionOpen: Option.isNone(input.span.closedAt),
    base: input.span.opened.baseRevision,
    finalTree: Option.isSome(stop) ? Option.none() : input.walk.finalTree,
    selfCheck: checked.result,
    mismatches: checked.mismatches,
    complete:
      Option.isNone(finalStop) && checked.result === SelfCheckResults.Passed,
    blindSpots: accountBlindSpots,
    rows: read.rows,
    stop: finalStop,
    paths: pathHistories(read.rows),
  })
}

/** One more row read; nothing once a read has stopped the rows. */
const rowStep = (state: RowsRead, rowRead: RowRead): RowsRead =>
  Option.isSome(state.stop)
    ? state
    : Result.match(Result.flatMap(rowRead.read, shownTransitions), {
        onFailure: (failed) => ({
          ...state,
          stop: Option.some(stopAt(rowRead.row, failed)),
        }),
        onSuccess: (transitions) => ({
          ...state,
          rows: Arr.appendAll(state.rows, shownRow(rowRead.row, transitions)),
        }),
      })

/**
 * The row with its paths: an empty link is left out except a back-up; an
 * exclude-rules row is shown as it is.
 */
const shownRow = (
  row: AccountRow,
  transitions: ReadonlyArray<PathTransition>,
): ReadonlyArray<AccountRow> =>
  Schema.is(AccountLink)(row) ? linkShown(row, transitions) : [row]

/** A link with its paths, or nothing for an empty non-restore link. */
const linkShown = (
  link: AccountLink,
  transitions: ReadonlyArray<PathTransition>,
): ReadonlyArray<AccountRow> =>
  Arr.isReadonlyArrayEmpty(transitions) && link.kind !== AccountRowKinds.BackUp
    ? Arr.empty()
    : [withTransitions(link, transitions)]

/** A link with its paths. */
const withTransitions = (
  link: AccountLink,
  transitions: ReadonlyArray<PathTransition>,
): AccountLink =>
  new AccountLink({
    ...Struct.omit(link, ["_tag", "transitions"]),
    transitions,
  })

/** The stop at a row whose read failed. */
const stopAt = (row: AccountRow, failed: LinkReadFailed): Unsupported =>
  new Unsupported({
    reason: failed.reason,
    where: new AtEvent({
      position: row.position,
      opId: Schema.is(AccountLink)(row) ? row.opId : Option.none(),
    }),
    detail: failed.detail,
  })

/**
 * The self-check of `rows` against the base-to-final read; a read that
 * failed, or that was not made, stops the account at the self-check.
 */
const checkedOf = (
  rows: ReadonlyArray<AccountRow>,
  baseToFinal: Option.Option<LinkRead>,
): Checked =>
  Option.match(baseToFinal, {
    onNone: () => notRun,
    onSome: (read) =>
      Result.match(Result.flatMap(read, shownTransitions), {
        onFailure: (failed) => ({
          ...notRun,
          stop: Option.some(
            new Unsupported({
              reason: failed.reason,
              where: new AtSelfCheck(),
              detail: failed.detail,
            }),
          ),
        }),
        onSuccess: (whole) => ({
          ...selfCheck(Arr.flatMap(rows, transitionsOf), whole),
          stop: Option.none(),
        }),
      }),
  })

/** A row's changes; none for an exclude-rules row. */
const transitionsOf = (row: AccountRow): ReadonlyArray<PathTransition> =>
  Schema.is(AccountLink)(row) ? row.transitions : Arr.empty()
