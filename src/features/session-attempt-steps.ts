// How an attempt's events change the open session: its intent adds it and
// each later event updates it.
import { Array as Arr, Match } from "effect"
import type { Intended } from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { OpId } from "../domain/ids.ts"
import type { SessionAttempt } from "../domain/session-state.ts"
import {
  attestedBy,
  briefBy,
  finishedBy,
  launchedBy,
  newAttempt,
} from "./session-attempts.ts"
import { inSession, type OpenRunning } from "./session-running.ts"

/**
 * The effect of an attempt's event on the open session: its intent adds
 * it, and its brief, launch, finish and the owner's end update it; any
 * other event changes nothing.
 */
export const attemptStep = (
  open: OpenRunning,
  event: ProjectEvent,
): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("Intended", (intent) => withAttempt(open, intent)),
    Match.tag("BriefRecorded", (brief) =>
      inSession(open, brief.sessionId, (current) =>
        updateAttempt(current, brief.opId, briefBy(brief)),
      ),
    ),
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

/** Adds an attempt; the line counts the corrections when the fold ends. */
const withAttempt = (open: OpenRunning, intent: Intended): OpenRunning => ({
  ...open,
  session: {
    ...open.session,
    attempts: Arr.append(open.session.attempts, newAttempt(intent)),
  },
})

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
