// The assisted session fold (plan "Commands and their prerequisites",
// "Write protocol", "Outcomes and usable attempts"): the state of the
// current session, read from the project log alone. One session is open
// at a time; an attempt belongs to the session open when its `Intended`
// was written, and events naming another session are ignored. The fold
// has no clock input, so nothing changes state but a log event.
import { Array as Arr, Match, Option, Schema } from "effect"
import { Clients } from "../domain/clients.ts"
import {
  BackUpRequested,
  type FindingOverruled,
  type FindingsRecorded,
  type Intended,
  type ProjectEvent,
  type ReportRecorded,
  RetryRequested,
  type RoundsGranted,
  type RulingAdded,
  type SessionClosed,
  type SessionOpened,
} from "../domain/events.ts"
import type { OpId } from "../domain/ids.ts"
import {
  AttemptIncomplete,
  AwaitingHandoff,
  type HeldResult,
  Interrupted,
  NoSession,
  OpenNoAttempt,
  type OpenSession,
  Rejected,
  type RestoreRequest,
  type SessionAttempt,
  SessionEnded,
  type SessionFold,
  type SessionState,
} from "../domain/session-state.ts"
import {
  attestedBy,
  briefBy,
  finishedBy,
  isIncomplete,
  launchedBy,
  newAttempt,
} from "./session-attempts.ts"
import {
  backUpTargets,
  correctionsCounted,
  isWithdrawn,
  openLine,
  reviewedTreeOf,
  type SessionLine,
  stepLine,
} from "./session-line.ts"
import { usable } from "./step-outcome.ts"
import { armedWaiver } from "./waiver.ts"

/** The fold's running state: the open session, or the last one's end. */
interface Running {
  readonly open: Option.Option<OpenRunning>
  readonly ended: Option.Option<SessionEnded>
}

/**
 * An open session as the fold builds it, with its latest rejection and
 * its line (session-line.ts), from which the position, the corrections
 * counted and the reviewed tree are read when the fold ends.
 */
interface OpenRunning {
  readonly session: OpenSession
  readonly rejected: Option.Option<OpId>
  readonly line: SessionLine
}

/**
 * Folds the project log into the current session's state and the armed
 * waiver of each provider. States: `NoSession`; `SessionEnded`;
 * `OpenNoAttempt`; `AttemptIncomplete` while an attempt has no `Finished`
 * and one of those lacks the owner's attestation; `Interrupted` once
 * every incomplete attempt has it; `Rejected` after the owner's
 * rejection; and `AwaitingHandoff` after the last attempt finished, with
 * its role, outcome and usability. An incomplete attempt outranks a
 * rejection, and a rejection outranks the attempt at the line's
 * position. The open session also carries its rulings in order with
 * their supersede marks, each usable review's recorded findings, the
 * overruled findings, its grants of correction rounds and the restore it
 * is held by (v0.2.0); none of these changes the state's tag.
 *
 * The session's line (session-line.ts; dogfood-8b owner rulings 3 and 4)
 * decides the rest: the corrections counted, the reviewed tree, and the
 * attempt awaiting its handoff, which is the attempt at the position, not
 * the last in the log. An attempt `StepRetried` withdrew is never
 * incomplete, so after it the state is what it was before that attempt's
 * `Intended`; a waiver it used stays used. `BackedUp` moves the position
 * to its target and clears any rejection.
 */
export const foldSession = (log: ReadonlyArray<ProjectEvent>): SessionFold => ({
  state: stateOf(Arr.reduce(log, initial, step)),
  armedWaivers: {
    [Clients.Claude]: armedWaiver(log, Clients.Claude),
    [Clients.Codex]: armedWaiver(log, Clients.Codex),
  },
})

/** No session opened yet. */
const initial: Running = { open: Option.none(), ended: Option.none() }

/** The running state after one event; events outside a session change nothing. */
const step = (running: Running, event: ProjectEvent): Running =>
  Match.value(event).pipe(
    Match.tag("SessionOpened", openedBy),
    Match.tag("SessionClosed", (closed) => closedBy(running, closed)),
    Match.orElse(() => inOpen(running, (open) => openStep(open, event))),
  )

/** A fresh open session; whatever came before is no longer current. */
const openedBy = (opened: SessionOpened): Running => ({
  open: Option.some({
    session: {
      opened,
      attempts: [],
      reports: [],
      corrections: 0,
      reviewedTree: Option.none(),
      rulings: [],
      findings: [],
      overrules: [],
      roundsGranted: [],
      heldRestore: Option.none(),
      backUpTargets: [],
    },
    rejected: Option.none(),
    line: openLine(opened),
  }),
  ended: Option.none(),
})

/** Closes the open session when the close names it. */
const closedBy = (running: Running, closed: SessionClosed): Running =>
  Option.exists(running.open, (open) => names(open, closed.sessionId))
    ? {
        open: Option.none(),
        ended: Option.some(
          new SessionEnded({ sessionId: closed.sessionId, how: closed.how }),
        ),
      }
    : running

/** Applies `change` to the open session, if there is one. */
const inOpen = (
  running: Running,
  change: (open: OpenRunning) => OpenRunning,
): Running => ({ ...running, open: Option.map(running.open, change) })

/** One event's effect on the open session and on its line. */
const openStep = (open: OpenRunning, event: ProjectEvent): OpenRunning => ({
  ...sessionStep(open, event),
  line: stepLine(open.line, event),
})

/** One event's effect on the open session's facts, its rejection and its hold. */
const sessionStep = (open: OpenRunning, event: ProjectEvent): OpenRunning =>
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
    Match.tag("ReportRecorded", (report) =>
      inSession(open, report.sessionId, withReport(report)),
    ),
    Match.tag("HandoffRejected", (rejection) =>
      inSession(open, rejection.sessionId, (current) => ({
        ...current,
        rejected: Option.some(rejection.fromOpId),
      })),
    ),
    Match.tag("FindingsRecorded", (recorded) =>
      inSession(open, recorded.sessionId, withFindings(recorded)),
    ),
    Match.tag("RulingAdded", (added) =>
      inSession(open, added.sessionId, withRuling(added)),
    ),
    Match.tag("FindingOverruled", (overruled) =>
      inSession(open, overruled.sessionId, withOverrule(overruled)),
    ),
    Match.tag("RoundsGranted", (granted) =>
      inSession(open, granted.sessionId, withRounds(granted)),
    ),
    Match.tag("RetryRequested", "BackUpRequested", (requested) =>
      inSession(
        open,
        requested.sessionId,
        heldBy(Option.some({ request: requested, last: Option.none() })),
      ),
    ),
    Match.tag("StepRetried", (retried) =>
      inSession(open, retried.sessionId, released(Schema.is(RetryRequested))),
    ),
    Match.tag("BackedUp", (backedUp) =>
      inSession(open, backedUp.sessionId, (current) => ({
        ...released(Schema.is(BackUpRequested))(current),
        rejected: Option.none(),
      })),
    ),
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

/** Whether `open` is the session `sessionId` names. */
const names = (open: OpenRunning, sessionId: string): boolean =>
  open.session.opened.sessionId === sessionId

/** Applies `change` only when the event names the open session. */
const inSession = (
  open: OpenRunning,
  sessionId: string,
  change: (current: OpenRunning) => OpenRunning,
): OpenRunning => (names(open, sessionId) ? change(open) : open)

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

/** Keeps a recorded report. */
const withReport =
  (report: ReportRecorded) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: {
      ...open.session,
      reports: Arr.append(open.session.reports, report),
    },
  })

/** Keeps a usable review's recorded findings. */
const withFindings =
  (recorded: FindingsRecorded) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: {
      ...open.session,
      findings: Arr.append(open.session.findings, recorded),
    },
  })

/**
 * Adds a ruling at the end of the session's rulings, and marks the ruling
 * it supersedes, if any, as superseded by it. A ruling already marked
 * keeps its first mark; the command rules refuse a second supersession.
 */
const withRuling =
  (added: RulingAdded) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: {
      ...open.session,
      rulings: Arr.append(
        Arr.map(open.session.rulings, (ruling) =>
          Option.contains(added.supersedes, ruling.id) &&
          Option.isNone(ruling.supersededBy)
            ? { ...ruling, supersededBy: Option.some(added.rulingId) }
            : ruling,
        ),
        {
          id: added.rulingId,
          text: added.text,
          supersedes: added.supersedes,
          supersededBy: Option.none(),
        },
      ),
    },
  })

/** Keeps an overruled finding, named by its review and its finding id. */
const withOverrule =
  (overruled: FindingOverruled) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: {
      ...open.session,
      overrules: Arr.append(open.session.overrules, {
        reviewOpId: overruled.reviewOpId,
        findingId: overruled.findingId,
        rulingId: overruled.rulingId,
      }),
    },
  })

/** Keeps a grant of correction rounds, its count and its note. */
const withRounds =
  (granted: RoundsGranted) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: {
      ...open.session,
      roundsGranted: Arr.append(open.session.roundsGranted, {
        count: granted.count,
        note: granted.note,
      }),
    },
  })

/** The state the running fold ends in. */
const stateOf = (running: Running): SessionState =>
  Option.match(running.open, {
    onNone: () => Option.getOrElse(running.ended, () => new NoSession()),
    onSome: openState,
  })

/**
 * An open session's state: incomplete, then rejected, then the attempt at
 * the line's position. The session's corrections, reviewed tree and
 * back-up targets are the line's (dogfood-8c owner ruling 4: the rules
 * read the targets from the state); a withdrawn attempt is never
 * incomplete.
 */
const openState = (open: OpenRunning): SessionState => {
  const session: OpenSession = {
    ...open.session,
    corrections: correctionsCounted(open.line),
    reviewedTree: reviewedTreeOf(open.line),
    backUpTargets: backUpTargets(open.line),
  }
  const incomplete = Arr.filter(
    session.attempts,
    (attempt) =>
      isIncomplete(attempt) && !isWithdrawn(open.line, attempt.intent.opId),
  )
  return Arr.isReadonlyArrayNonEmpty(incomplete)
    ? incompleteState(session, incomplete)
    : Option.match(open.rejected, {
        onSome: (fromOpId) => new Rejected({ session, fromOpId }),
        onNone: () => positionState(session, open.line),
      })
}

/** Interrupted when the owner attested every incomplete attempt. */
const incompleteState = (
  session: OpenSession,
  incomplete: ReadonlyArray<SessionAttempt>,
): SessionState =>
  Arr.every(incomplete, (attempt) => Option.isSome(attempt.endedByOwner))
    ? new Interrupted({ session, incomplete })
    : new AttemptIncomplete({ session, incomplete })

/**
 * Awaiting a handoff after the attempt at the line's position, or open
 * with no attempt when the position is the open (dogfood-8b owner ruling
 * 4: the position, not the last attempt in the log).
 */
const positionState = (session: OpenSession, line: SessionLine): SessionState =>
  Option.getOrElse(
    Option.flatMap(
      Option.flatMap(line.position, (opId) =>
        Arr.findFirst(
          session.attempts,
          (attempt) => attempt.intent.opId === opId,
        ),
      ),
      awaitedAfter(session),
    ),
    (): SessionState => new OpenNoAttempt({ session }),
  )

/** The handoff awaited after a finished attempt. */
const awaitedAfter = (session: OpenSession) => (attempt: SessionAttempt) =>
  Option.map(attempt.finished, (finish) => {
    const role = attempt.intent.step.role
    return new AwaitingHandoff({
      session,
      opId: attempt.intent.opId,
      role,
      outcome: finish.outcome,
      usable: usable(role, finish.outcome),
    })
  })
