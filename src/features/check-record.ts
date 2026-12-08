// What the log records of checks (shared session record design, section
// 4; dogfood-26 rulings 2 and 5), read from the events alone: each check
// with its launcher, its last started holder, its entries' records and its
// end, and each waiver, in log order. Every match is by op id, so another
// check's record never counts; a session's checks are those its id names.
import { Array as Arr, Option, Schema } from "effect"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../domain/check-events.ts"
import type { OpId } from "../domain/ids.ts"
import { LauncherRecorded } from "../domain/launcher.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionId } from "../domain/session.ts"
import { firstOf, type OpEvent } from "./await-operation.ts"

/**
 * One check as the log records it: its intent, its launcher record, the
 * last of its entries to start, each entry's record in log order, and its
 * end, none until `CheckEnded` is appended.
 */
export interface CheckRecord {
  readonly intended: CheckIntended
  readonly launcher: Option.Option<LauncherRecorded>
  readonly started: Option.Option<CheckCommandStarted>
  readonly entries: ReadonlyArray<CheckCommandRecorded>
  readonly ended: Option.Option<CheckEnded>
}

/** A check or a waiver, as the log ordered their first events. */
export type CheckItem = CheckRecord | CheckWaived

/**
 * Every check in the log, of any session, in the order of their intents.
 */
export const checksIn = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<CheckRecord> =>
  Arr.map(Arr.filter(events, Schema.is(CheckIntended)), recordIn(events))

/**
 * The checks and waivers of session `sessionId`, in the order of their
 * first events: a check's intent, a waiver itself.
 */
export const sessionCheckItems = (
  events: ReadonlyArray<ProjectEvent>,
  sessionId: SessionId,
): ReadonlyArray<CheckItem> =>
  Arr.getSomes(Arr.map(events, itemOf(events, sessionId)))

/** Whether an item is a waiver. */
export const isWaiver = (item: CheckItem): item is CheckWaived =>
  Schema.is(CheckWaived)(item)

/** The check `opId` names, none when no intent has it. */
export const checkNamed = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): Option.Option<CheckRecord> =>
  Option.map(firstOf(events, CheckIntended, opId), recordIn(events))

/** A check's record from its intent and the events of its op id. */
const recordIn =
  (events: ReadonlyArray<ProjectEvent>) =>
  (intended: CheckIntended): CheckRecord => ({
    intended,
    launcher: firstOf(events, LauncherRecorded, intended.opId),
    started: Arr.last(ofCheck(events, CheckCommandStarted, intended.opId)),
    entries: ofCheck(events, CheckCommandRecorded, intended.opId),
    ended: firstOf(events, CheckEnded, intended.opId),
  })

/** Every event of class `member` with op id `opId`, in log order. */
const ofCheck = <A extends OpEvent, I>(
  events: ReadonlyArray<ProjectEvent>,
  member: Schema.Codec<A, I>,
  opId: OpId,
): ReadonlyArray<A> =>
  Arr.filter(Arr.filter(events, Schema.is(member)), hasOpId(opId))

/** Whether an event names operation `opId`. */
const hasOpId =
  (opId: OpId) =>
  (event: OpEvent): boolean =>
    event.opId === opId

/** An event as the session's check or waiver, when it is one. */
const itemOf =
  (events: ReadonlyArray<ProjectEvent>, sessionId: SessionId) =>
  (event: ProjectEvent): Option.Option<CheckItem> =>
    Schema.is(CheckIntended)(event) && event.sessionId === sessionId
      ? Option.some(recordIn(events)(event))
      : Schema.is(CheckWaived)(event) && event.sessionId === sessionId
        ? Option.some(event)
        : Option.none()
