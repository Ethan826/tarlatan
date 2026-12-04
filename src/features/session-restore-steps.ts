// How the restore events change the open session: a held retry or back-up,
// its release and its last result.
import { Match, Option, Schema } from "effect"
import { BackUpRequested, RetryRequested } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type {
  HeldResult,
  OpenSession,
  RestoreRequest,
} from "../domain/session-state.ts"
import { inSession, type OpenRunning } from "./session-running.ts"

/**
 * The effect of a restore's events on the open session: the request,
 * release and result steps in turn, each of which changes nothing for an
 * event that is not its own.
 */
export const restoreStep = (
  open: OpenRunning,
  event: ProjectEvent,
): OpenRunning =>
  resultStep(releaseStep(requestStep(open, event), event), event)

/** A retry or back-up request holds the session. */
const requestStep = (open: OpenRunning, event: ProjectEvent): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("RetryRequested", "BackUpRequested", (requested) =>
      inSession(
        open,
        requested.sessionId,
        heldBy(Option.some({ request: requested, last: Option.none() })),
      ),
    ),
    Match.orElse(() => open),
  )

/**
 * A complete restore releases the session: a back-up also clears the
 * rejection.
 */
const releaseStep = (open: OpenRunning, event: ProjectEvent): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("StepRetried", (retried) =>
      inSession(open, retried.sessionId, released(Schema.is(RetryRequested))),
    ),
    Match.tag("BackedUp", (backedUp) =>
      inSession(open, backedUp.sessionId, (current) => ({
        ...released(Schema.is(BackUpRequested))(current),
        rejected: Option.none(),
      })),
    ),
    Match.orElse(() => open),
  )

/** An incomplete or unverified result stays held as the last result. */
const resultStep = (open: OpenRunning, event: ProjectEvent): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("RetryIncomplete", "RetryUnverified", (result) =>
      inSession(
        open,
        result.sessionId,
        stillHeld(Schema.is(RetryRequested), result),
      ),
    ),
    Match.tag("BackUpIncomplete", "BackUpUnverified", (result) =>
      inSession(
        open,
        result.sessionId,
        stillHeld(Schema.is(BackUpRequested), result),
      ),
    ),
    Match.orElse(() => open),
  )

/** Sets the restore the session is held by. */
const heldBy =
  (held: OpenSession["heldRestore"]) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: { ...open.session, heldRestore: held },
  })

/**
 * A complete restore (`StepRetried` or `BackedUp`) releases the hold of a
 * request of its own command (`ofCommand`); a hold by the other command
 * stays.
 */
const released =
  (ofCommand: (request: RestoreRequest) => boolean) =>
  (open: OpenRunning): OpenRunning =>
    Option.exists(open.session.heldRestore, (held) => ofCommand(held.request))
      ? heldBy(Option.none())(open)
      : open

/**
 * An incomplete or unverified result becomes the last result of a held
 * request of its own command (`ofCommand`), which stays held; with no such
 * request it changes nothing.
 */
const stillHeld =
  (ofCommand: (request: RestoreRequest) => boolean, result: HeldResult) =>
  (open: OpenRunning): OpenRunning =>
    Option.match(
      Option.filter(open.session.heldRestore, (held) =>
        ofCommand(held.request),
      ),
      {
        onNone: () => open,
        onSome: (held) =>
          heldBy(Option.some({ ...held, last: Option.some(result) }))(open),
      },
    )
