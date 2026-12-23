// The open session's logged changes as `status` shows them (dogfood-22
// owner ruling 11): each `ChangeRecorded` in log order with whether its
// published patch is present at its digest, read as the reports' files
// are read. Status takes no snapshot and reports no drift.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { ChangeRecorded } from "../domain/change-events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionState } from "../domain/session-state.ts"
import { openSessionOf } from "../features/session-phases.ts"
import { fileIntact, type RecordedDigests } from "./recorded-files.ts"

/**
 * One logged change of the open session and whether its patch file is
 * present at its recorded digest.
 */
export const ChangeStatus = Schema.Struct({
  change: ChangeRecorded,
  patchIntact: Schema.Boolean,
})
/** One logged change in a status report; see {@link ChangeStatus}. */
export type ChangeStatus = typeof ChangeStatus.Type

/**
 * The open session's `ChangeRecorded` events in log order, another
 * session's left out, each with its patch's integrity by `digests`; empty
 * with no session open.
 */
export const changeStatuses = (
  digests: RecordedDigests,
  state: SessionState,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.forEach(sessionChanges(state, events), (change) =>
    Effect.map(
      fileIntact(digests, change.patchFile, change.patchDigest),
      (patchIntact): ChangeStatus => ({ change, patchIntact }),
    ),
  )

/** The open session's changes in log order; none with no session open. */
const sessionChanges = (
  state: SessionState,
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<ChangeRecorded> =>
  Option.match(openSessionOf(state), {
    onNone: () => Arr.empty(),
    onSome: (session) =>
      Arr.filter(
        Arr.filter(events, Schema.is(ChangeRecorded)),
        (change) => change.sessionId === session.opened.sessionId,
      ),
  })
