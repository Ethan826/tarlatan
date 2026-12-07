// How an attempt's events change the open session: its intent adds it and
// each later event updates it. A departure's `ClientChosen` comes before
// the attempt's `Intended` in batch I (dogfood-23 owner ruling 17), so the
// fold holds it until that intent takes it.
import { Array as Arr, Match, Option } from "effect"
import type { ClientChosen, Intended } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpId } from "../domain/ids.ts"
import type { SessionAttempt } from "../domain/session-state.ts"
import {
  attestedBy,
  briefBy,
  finishedBy,
  launchedBy,
  newAttempt,
  scopedBy,
} from "./session-attempts.ts"
import { inSession, type OpenRunning } from "./session-running.ts"

/**
 * The effect of an attempt's event on the open session: a `ClientChosen`
 * of the session waits for its intent, the intent adds the attempt with
 * it, and the brief, scope, launch, finish and the owner's end update it;
 * any other event changes nothing.
 */
export const attemptStep = (
  open: OpenRunning,
  event: ProjectEvent,
): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("ClientChosen", (chosen) =>
      inSession(open, chosen.sessionId, (current) => ({
        ...current,
        pendingChosen: Option.some(chosen),
      })),
    ),
    Match.tag("Intended", (intent) => withAttempt(open, intent)),
    Match.tag("BriefRecorded", (brief) =>
      inSession(open, brief.sessionId, (current) =>
        updateAttempt(current, brief.opId, briefBy(brief)),
      ),
    ),
    Match.tag("ReviewScoped", (scoped) =>
      inSession(open, scoped.sessionId, (current) =>
        updateAttempt(current, scoped.opId, scopedBy(scoped)),
      ),
    ),
    Match.orElse(() => endStep(open, event)),
  )

/** The launch, finish and owner's end of an attempt; others change nothing. */
const endStep = (open: OpenRunning, event: ProjectEvent): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("Launched", (launch) =>
      updateAttempt(open, launch.opId, launchedBy(launch)),
    ),
    Match.tag("Finished", (finish) =>
      updateAttempt(open, finish.opId, finishedBy(finish)),
    ),
    Match.tag("StepEndedByOwner", (ended) =>
      updateAttempt(open, ended.opId, attestedBy(ended)),
    ),
    Match.orElse(() => open),
  )

/**
 * Adds an attempt, with the waiting `ClientChosen` when it names this
 * attempt; the waiting one is dropped either way. The line counts the
 * corrections when the fold ends.
 */
const withAttempt = (open: OpenRunning, intent: Intended): OpenRunning => ({
  ...open,
  session: {
    ...open.session,
    attempts: Arr.append(
      open.session.attempts,
      newAttempt(intent, Option.filter(open.pendingChosen, names(intent))),
    ),
  },
  pendingChosen: Option.none(),
})

/** Whether a departure names the attempt `intent` starts. */
const names =
  (intent: Intended) =>
  (chosen: ClientChosen): boolean =>
    chosen.opId === intent.opId

/** Applies `change` to the attempt `opId`, leaving the others alone. */
const updateAttempt = (
  open: OpenRunning,
  opId: OpId,
  change: (attempt: SessionAttempt) => SessionAttempt,
): OpenRunning => ({
  ...open,
  session: {
    ...open.session,
    attempts: Arr.map(open.session.attempts, (attempt) =>
      attempt.intent.opId === opId ? change(attempt) : attempt,
    ),
  },
})
