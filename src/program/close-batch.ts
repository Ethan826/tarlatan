// The batch `session close --finished` appends once every rule passed:
// [`ReviewChecked`, `GateWaived` with `--without-gate` only, `SessionClosed`,
// a `WaiverExpired` per armed waiver] (client selection design, "The gate at
// close"; dogfood-23 owner ruling 7). Apart from handoff.ts so each module
// stays short.
import { Effect, Option, Schema, Struct } from "effect"
import { ChangeNote, PostReviewChange } from "../domain/change-events.ts"
import { ShownCheckItem } from "../domain/check-status.ts"
import { GateWaived, SessionClosed } from "../domain/events.ts"
import { reviewCheckedOf } from "../features/session-changes.ts"
import type { Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { Attestations, CloseKinds } from "../domain/session.ts"
import type { OpenSession, SessionFold } from "../domain/session-state.ts"
import { awaitedHandoff } from "./handoff-facts.ts"
import { WaiverNoteInvalid } from "./session-errors.ts"
import { waiverExpiries } from "./session.ts"

/** The close's own options the batch records. */
export interface CloseNote {
  /** The owner's `--note`, empty when none was given. */
  readonly note: string
  /**
   * With `--without-gate`, the note decoded as a `ChangeNote` by
   * {@link waiverNoteOf} before the close read anything: the gate rule was
   * skipped, recorded as `GateWaived` with it. None without the switch.
   */
  readonly waiver: Option.Option<ChangeNote>
}

const finishedCloseClass = Schema.TaggedClass<FinishedClose>()

/**
 * The gate waiver's note for `close --finished` (dogfood-23 owner ruling
 * 7; correction 2, finding F4): with `withoutGate`, `note` decoded as a
 * `ChangeNote`, else `WaiverNoteInvalid`; none without it. The facade
 * already refuses such a note with exit 2; this check holds the same rule
 * for any other caller, and `closeFinished` runs it before the lock, the
 * settle step, the HEAD read and the snapshot.
 */
export const waiverNoteOf = (
  note: string,
  withoutGate: boolean,
): Effect.Effect<Option.Option<ChangeNote>, WaiverNoteInvalid> =>
  withoutGate
    ? Effect.map(decodedWaiverNote(note), Option.some)
    : Effect.succeed(Option.none())

/** `note` as a `ChangeNote`, or `WaiverNoteInvalid`. */
const decodedWaiverNote = (note: string) =>
  Effect.mapError(
    Effect.fromOption(Schema.decodeUnknownOption(ChangeNote)(note)),
    () => new WaiverNoteInvalid({ note }),
  )

/**
 * What `close --finished` prints (dogfood-25 owner ruling 6): the
 * `SessionClosed` as it encodes, then `check`, right after `attests`, the
 * completed check or waiver on the final tree as status encodes
 * `satisfied`, absent when there is none or `checks` is not configured
 * (dogfood-27 ruling 7), then `postReviewChanges`, the session's changes
 * logged since the review, each with its `opId`, `by`, `note`, `paths` and
 * `patchDigest`; empty when there is none, as in a session from before
 * dogfood-25. One JSON document.
 */
export class FinishedClose extends finishedCloseClass("SessionClosed", {
  ...Struct.omit(SessionClosed.fields, ["_tag"]),
  check: Schema.OptionFromOptionalKey(ShownCheckItem),
  postReviewChanges: Schema.Array(PostReviewChange),
}) {}

/**
 * The close's batch for the review awaited in `fold`, the snapshot tree
 * `currentTree` and the owner's `close`: the reviewed tree checked, with
 * the changes logged since the review when the snapshot is not the
 * reviewed tree (dogfood-25 owner ruling 2), then, with a gate waiver,
 * `GateWaived` with its note, which is also `SessionClosed`'s, then
 * `SessionClosed` and the waivers' expiries; and what the close prints,
 * with `check`, the check standing on the final tree (dogfood-27 ruling
 * 7). No event records the check.
 */
export const finishedBatch = (
  fold: SessionFold,
  session: OpenSession,
  currentTree: Revision,
  close: CloseNote & { readonly check: Option.Option<ShownCheckItem> },
) =>
  Effect.gen(function* () {
    const review = yield* Effect.fromOption(awaitedHandoff(fold.state))
    const { sessionId } = session.opened
    const checked = reviewCheckedOf({
      sessionId,
      reviewOpId: review.opId,
      reviewedTree: yield* Effect.fromOption(session.reviewedTree),
      tree: currentTree,
      postReviewChanges: session.postReviewChanges,
    })
    const closed = new SessionClosed({
      sessionId,
      how: CloseKinds.Finished,
      note: close.note,
      attests: Option.some(Attestations.QuiescenceAndInspection),
    })
    const batch: ReadonlyArray<ProjectEvent> = [
      checked,
      ...gateWaived(session, close.waiver),
      closed,
      ...waiverExpiries(fold),
    ]
    return { batch, shown: shownClose(closed, session, close.check) }
  })

/**
 * What the close prints: `closed`, the check on the final tree and the
 * session's changes since review.
 */
const shownClose = (
  closed: SessionClosed,
  session: OpenSession,
  check: Option.Option<ShownCheckItem>,
) =>
  new FinishedClose({
    sessionId: closed.sessionId,
    how: closed.how,
    note: closed.note,
    attests: closed.attests,
    check,
    postReviewChanges: session.postReviewChanges,
  })

/** `GateWaived` with the note when the gate was waived; none otherwise. */
const gateWaived = (
  session: OpenSession,
  waiver: Option.Option<ChangeNote>,
): ReadonlyArray<ProjectEvent> =>
  Option.toArray(
    Option.map(
      waiver,
      (note) => new GateWaived({ sessionId: session.opened.sessionId, note }),
    ),
  )
