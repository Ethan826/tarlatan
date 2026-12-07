// How the owner's records change the open session: reports, findings,
// rulings, overrules, grants of correction rounds and the recorded policy.
import { Array as Arr, Match, Option } from "effect"
import type {
  FindingOverruled,
  FindingsRecorded,
  PolicyRecorded,
  ReportRecorded,
  RoundsGranted,
  RulingAdded,
} from "../domain/events.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { inSession, type OpenRunning } from "./session-running.ts"

/**
 * The effect of the owner's records on the open session: a report, a
 * rejection, findings, a ruling, an overrule, a grant of rounds or the
 * recorded policy; any other event changes nothing.
 */
export const recordStep = (
  open: OpenRunning,
  event: ProjectEvent,
): OpenRunning =>
  Match.value(event).pipe(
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
    Match.orElse(() => sessionRecordStep(open, event)),
  )

/**
 * The effect of a grant of rounds or the recorded policy; any other event
 * changes nothing.
 */
const sessionRecordStep = (
  open: OpenRunning,
  event: ProjectEvent,
): OpenRunning =>
  Match.value(event).pipe(
    Match.tag("RoundsGranted", (granted) =>
      inSession(open, granted.sessionId, withRounds(granted)),
    ),
    Match.tag("PolicyRecorded", (recorded) =>
      inSession(open, recorded.sessionId, withPolicy(recorded)),
    ),
    Match.orElse(() => open),
  )

/**
 * Keeps the policy `session open` recorded and its sources (dogfood-24
 * owner ruling 2); the open batch holds one, right after `SessionOpened`.
 */
const withPolicy =
  (recorded: PolicyRecorded) =>
  (open: OpenRunning): OpenRunning => ({
    ...open,
    session: {
      ...open.session,
      policy: recorded.policy,
      policySources: Option.some(recorded.sources),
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
