// The patches of the changes a brief shows (shared session record design,
// section 6; dogfood-25 owner rulings 5 and 14): the session's changes
// logged since the review, each with its published patch read and checked
// against the digest its `ChangeRecorded` records. `review` and `correct`
// read them while preparing the launch, so a patch that changed or cannot
// be read stops the command before batch I, as the findings file does.
// Each patch is read with Runtime's `readRegularFile`, which never blocks
// and never follows a link, so a patch replaced by a FIFO with no writer,
// a link, a directory or any other entry that is not a regular file is
// `ChangePatchUnreadable` instead of holding the project lock (finding F2
// of review mxdipt2p-ex8mkr). The brief they go into is bounded to one
// argument's limit, with patches as pointers as far as needed, before
// batch I (`briefWithin`; finding F1 of review mxdl9zjt-ac9eg2).
import { Array as Arr, Effect, Result } from "effect"
import type { ChangeRecorded } from "../domain/change-events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { maxBriefBytes } from "../domain/task-review.ts"
import { loggedChangesOf } from "../features/session-changes.ts"
import { briefSettlementsOf } from "../features/settlement-awaited.ts"
import { fittedBrief } from "../format/brief-budget.ts"
import type { LoggedChange, LoggedChanges } from "../format/brief-changes.ts"
import { readRegularFile } from "../runtime/regular-file-read.ts"
import { sha256Of } from "../runtime/state-file-publish.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import {
  BriefTooLarge,
  ChangePatchChanged,
  ChangePatchUnreadable,
} from "./session-errors.ts"

/**
 * The changes logged since the review the session's reviewed tree comes
 * from, or since the open with no review (its `postReviewChanges`), in log
 * order, each with its patch's bytes, and Runtime's strict UTF-8 decoder
 * the brief reads them with, and since dogfood-56 the settlements the
 * brief lists under its changes (`briefSettlementsOf`; ruling 14), the key
 * absent with none. Fails with `ChangePatchUnreadable` when no
 * regular file is at a patch's path (missing, a FIFO, a link, a
 * directory) or its read fails, and with `ChangePatchChanged` when its
 * SHA-256 is not the recorded `patchDigest`. No read blocks.
 */
export const loggedChangesShown = (
  session: OpenSession,
  events: ReadonlyArray<ProjectEvent>,
) =>
  Effect.map(
    Effect.forEach(loggedChangesOf(session, events), changeWithPatch),
    (changes): LoggedChanges => ({
      changes,
      utf8: strictUtf8,
      ...Arr.match(briefSettlementsOf(session), {
        onEmpty: () => ({}),
        onNonEmpty: (settlements) => ({ settlements }),
      }),
    }),
  )

/**
 * The brief `render` makes of `logged` within one argument's limit, with
 * the largest patches shown as pointers as far as needed (`fittedBrief`;
 * finding F1 of review mxdl9zjt-ac9eg2). Fails with `BriefTooLarge` when
 * it does not fit even with every patch a pointer; `review` and `correct`
 * call it while preparing the launch, before batch I.
 */
export const briefWithin = <A extends LoggedChanges>(
  logged: A,
  render: (logged: A) => string,
): Effect.Effect<string, BriefTooLarge> =>
  Result.match(fittedBrief(logged, render), {
    onSuccess: (brief) => Effect.succeed(brief),
    onFailure: (bytes) =>
      Effect.fail(new BriefTooLarge({ bytes, limit: maxBriefBytes })),
  })

/**
 * One change with its patch's bytes, read without blocking and checked
 * against its digest.
 */
const changeWithPatch = (change: ChangeRecorded) =>
  Effect.gen(function* () {
    const unreadable = new ChangePatchUnreadable({
      opId: change.opId,
      path: change.patchFile,
    })
    const read = yield* Effect.mapError(
      readRegularFile(change.patchFile),
      () => unreadable,
    )
    const patch = yield* Effect.fromOption(read, () => unreadable)
    if (sha256Of(patch) !== change.patchDigest)
      return yield* new ChangePatchChanged({
        opId: change.opId,
        path: change.patchFile,
      })
    const logged: LoggedChange = { change, patch }
    return logged
  })
