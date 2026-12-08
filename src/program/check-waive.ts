// `tl check waive --note <reason>` (shared session record design, section
// 4; dogfood-26 ruling 7, owner confirmed): under the project lock,
// admitted as `tl check` is (a usable attempt awaiting its handoff, no held
// restore, the tree known, no drift, checks configured, no check running)
// and refused over a completed check or a waiver on the current tree; then
// one `CheckWaived` on that tree. It satisfies no gate yet (slice G).
import { Effect, Schema } from "effect"
import { ChangeNote } from "../domain/change-events.ts"
import { CheckWaived } from "../domain/check-events.ts"
import { OpId, Revision } from "../domain/ids.ts"
import { WaiveCheck } from "../domain/session-commands.ts"
import { waiveRefusals } from "../features/check-admission.ts"
import { checkAdmitted } from "./check-admission.ts"
import type { CheckContext } from "./check-context.ts"

/**
 * What `tl check waive` prints as its one JSON document: the waiver's
 * operation, the tree it waives and the note.
 */
export const WaiverResult = Schema.Struct({
  opId: OpId,
  tree: Revision,
  note: ChangeNote,
})
/** What `tl check waive` prints; see {@link WaiverResult}. */
export type WaiverResult = typeof WaiverResult.Type

/**
 * Runs `tl check waive` with `note` (see the module comment). Fails with
 * `CommandRefused` before anything is appended, and with any capability's
 * failure.
 */
export const waiveCheck = (context: CheckContext, note: ChangeNote) =>
  Effect.scoped(
    Effect.gen(function* () {
      yield* context.capabilities.lock
      const admitted = yield* checkAdmitted(
        context,
        new WaiveCheck(),
        waiveRefusals,
      )
      const waived = new CheckWaived({
        sessionId: admitted.session.opened.sessionId,
        opId: OpId.make(yield* context.capabilities.newId),
        tree: admitted.tree,
        note,
      })
      yield* context.capabilities.log.append(admitted.read.position, [waived])
      return {
        opId: waived.opId,
        tree: waived.tree,
        note,
      } satisfies WaiverResult
    }),
  )
