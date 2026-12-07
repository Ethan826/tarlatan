// The batch `session close --finished` appends once every rule passed:
// [`ReviewChecked`, `GateWaived` with `--without-gate` only, `SessionClosed`,
// a `WaiverExpired` per armed waiver] (client selection design, "The gate at
// close"; dogfood-23 owner ruling 7). Apart from handoff.ts so each module
// stays short.
import { Effect, Option, Schema } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { GateWaived, ReviewChecked, SessionClosed } from "../domain/events.ts"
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
 * The close's batch for the review awaited in `fold`, the snapshot tree
 * `currentTree` and the owner's `close`: the reviewed tree checked, then,
 * with a gate waiver, `GateWaived` with its note, which is also
 * `SessionClosed`'s, then `SessionClosed` and the waivers' expiries.
 */
export const finishedBatch = (
  fold: SessionFold,
  session: OpenSession,
  currentTree: Revision,
  close: CloseNote,
) =>
  Effect.gen(function* () {
    const review = yield* Effect.fromOption(awaitedHandoff(fold.state))
    const { sessionId } = session.opened
    const checked = new ReviewChecked({
      sessionId,
      reviewOpId: review.opId,
      reviewedTree: yield* Effect.fromOption(session.reviewedTree),
      currentTree,
    })
    const waived = gateWaived(session, close.waiver)
    const closed = new SessionClosed({
      sessionId,
      how: CloseKinds.Finished,
      note: close.note,
      attests: Option.some(Attestations.QuiescenceAndInspection),
    })
    const batch: ReadonlyArray<ProjectEvent> = [
      checked,
      ...waived,
      closed,
      ...waiverExpiries(fold),
    ]
    return { batch, closed }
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
