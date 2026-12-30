// The assisted session fold (plan "Commands and their prerequisites",
// "Write protocol", "Outcomes and usable attempts"): the state of the
// current session, read from the project log alone. One session is open
// at a time; an attempt belongs to the session open when its `Intended`
// was written, and events naming another session are ignored. The fold
// has no clock input, so nothing changes state but a log event.
import { Array as Arr, Match, Option } from "effect"
import { legacySessionPolicy } from "../domain/client-policy.ts"
import { Clients } from "../domain/clients.ts"
import { ReviewDue } from "../domain/next-review.ts"
import { ReviewScopes } from "../domain/review-scope.ts"
import { type SessionClosed, type SessionOpened } from "../domain/events.ts"
import { type ProjectEvent } from "../domain/project-event.ts"
import type { OpId } from "../domain/ids.ts"
import {
  type OpenSession,
  SessionEnded,
  type SessionFold,
} from "../domain/session-state.ts"
import { openLine, stepLine } from "./session-line.ts"
import { armedWaiver } from "./waiver.ts"
import { type Running, type OpenRunning, names } from "./session-running.ts"
import { restoreStep } from "./session-restore-steps.ts"
import { recordStep } from "./session-record-steps.ts"
import { attemptStep } from "./session-attempt-steps.ts"
import { stateOf } from "./session-state-of.ts"
import { changesStep } from "./session-changes.ts"
import { changeListStep, noChangeLists } from "./change-lists.ts"
import {
  currentTreeStep,
  FromOpen,
  keptStep,
  noKeptTrees,
} from "./session-current-tree.ts"

/** No session opened yet. */
const initial: Running = { open: Option.none(), ended: Option.none() }

/**
 * The next review a session holds until the fold ends, when
 * session-state-of.ts computes it from the line: the legacy map's first
 * review, which is what a session with no attempt owes under it.
 */
const notYetFolded = new ReviewDue({
  client: legacySessionPolicy.review.first,
  scope: ReviewScopes.Whole,
  gateOwed: false,
})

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
 * to its target and clears any rejection. The session's current tree is
 * stepped beside the line and resolved when the fold ends
 * (session-current-tree.ts; dogfood-22 owner ruling 4).
 */
export const foldSession = (log: ReadonlyArray<ProjectEvent>): SessionFold => ({
  state: stateOf(Arr.reduce(log, initial, step)),
  armedWaivers: {
    [Clients.Claude]: armedWaiver(log, Clients.Claude),
    [Clients.Codex]: armedWaiver(log, Clients.Codex),
  },
})

/**
 * The current change list of the open session after `log` (dogfood-56
 * ruling 8), the operations in the order the list holds them; none with
 * no session open. The fold keeps it beside the state; `status` shows only
 * what the settlements make of it, and the change lists' tests read it.
 */
export const currentChangeList = (
  log: ReadonlyArray<ProjectEvent>,
): Option.Option<ReadonlyArray<OpId>> =>
  Option.map(
    Arr.reduce(log, initial, step).open,
    (open) => open.changeLists.current,
  )

/**
 * The running state after one event; events outside a session change nothing.
 */
const step = (running: Running, event: ProjectEvent): Running =>
  Match.value(event).pipe(
    Match.tag("SessionOpened", openedBy),
    Match.tag("SessionClosed", (closed) => closedBy(running, closed)),
    Match.orElse(() => inOpen(running, (open) => openStep(open, event))),
  )

/** A fresh open session; whatever came before is no longer current. */
const openedBy = (opened: SessionOpened): Running => ({
  open: Option.some({
    session: sessionOpenedBy(opened),
    rejected: Option.none(),
    line: openLine(opened),
    currentTree: new FromOpen(),
    keptTrees: noKeptTrees(),
    pendingChosen: Option.none(),
    changes: Arr.empty(),
    changeLists: noChangeLists(),
  }),
  ended: Option.none(),
})

/** The facts of a session just opened: nothing in it yet. */
const sessionOpenedBy = (opened: SessionOpened): OpenSession => ({
  opened,
  attempts: Arr.empty(),
  reports: Arr.empty(),
  corrections: 0,
  reviewedTree: Option.none(),
  currentTree: Option.none(),
  rulings: Arr.empty(),
  findings: Arr.empty(),
  overrules: Arr.empty(),
  roundsGranted: Arr.empty(),
  heldRestore: Option.none(),
  backUpTargets: Arr.empty(),
  lastReview: Option.none(),
  standingGate: Option.none(),
  policy: legacySessionPolicy,
  policySources: Option.none(),
  nextReview: notYetFolded,
  postReviewChanges: Arr.empty(),
  postReviewTrees: Arr.empty(),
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

/**
 * One event's effect on the open session, on its line, on its current
 * tree, which reads the line and the hold as they were before the event,
 * on its logged changes, each counted against the line before it, and on
 * its change lists, read like the current tree (dogfood-56 ruling 8).
 */
const openStep = (open: OpenRunning, event: ProjectEvent): OpenRunning => ({
  ...sessionStep(open, event),
  line: stepLine(open.line, event),
  currentTree: currentTreeStep(open, event),
  keptTrees: keptStep(open.session.opened.sessionId, open.keptTrees, event),
  changes: changesStep(open.line, open.changes, event),
  changeLists: changeListStep(open, event),
})

/**
 * One event's effect on the open session's facts, its rejection and its
 * hold: the attempt, record and restore steps in turn, each of which
 * changes nothing for an event that is not its own.
 */
const sessionStep = (open: OpenRunning, event: ProjectEvent): OpenRunning =>
  restoreStep(recordStep(attemptStep(open, event), event), event)
