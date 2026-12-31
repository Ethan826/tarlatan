// The check of fact 10 at one point of a history (dogfood-56 ruling 1):
// the log and its twin, the same log without its `FindingSettled`s, give
// the same verdict for every member of the session command union but
// `overrule`, with dogfood-55's fixed arguments
// (overrule-elsewhere-commands.ts), and for `overrule` of each finding the
// ledger lists, named by its qualified id, each log judged with its own
// ledger (review my9ekknj-kbdqgt F1); the same standing gate and the same
// scheduled review; except that `review` may be allowed in one and refused
// in the other while a review that asked for changes awaits its correction
// and one of its recorded findings has a settlement awaiting a review,
// which the check decides from the events and the oracle's change list
// alone, never by the code that computes settlements (review
// my95ox2f-f12lh8 F1). The rules are judged with the same observations,
// and refusals are compared without the settlements a `WrongState` holds
// (R6). In that state
// `review` must be refused by the state rule in the twin, and with the
// settlements either allowed or refused without it, for reasons the twin
// gives or the accepted set's `TreeChanged`, both judged on a snapshot of
// the session's current tree. settlement-rules-property.test.ts and
// settle-elsewhere-property.test.ts run it (review my943vyd-qvyyy3 F2).
import { expect } from "@effect/vitest"
import { Option, Schema } from "effect"
import type { LedgerEntry } from "../../src/domain/account-ledger.ts"
import { FindingSettled, FindingsRecorded } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { Review } from "../../src/domain/session.ts"
import { AwaitingHandoff } from "../../src/domain/session-state.ts"
import {
  Allowed,
  allowed,
  Refused,
  TreeChanged,
  WrongState,
} from "../../src/features/command-rules.ts"
import {
  type CommandChecks,
  SnapshotObserved,
} from "../../src/features/command-checks.ts"
import { scheduledReviewOf } from "../../src/features/review-schedule.ts"
import { someFindingOverruled } from "../../src/features/rulings.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { good } from "./command-fixtures.ts"
import { commandsAfter } from "./overrule-elsewhere-commands.ts"
import {
  explicitOverrulesOf,
  type Judge,
  overrulesJudged,
  ownLedger,
} from "./overrule-verdicts.ts"

/** `events` without its settlements. */
export const settleTwinOf = (events: ReadonlyArray<ProjectEvent>) =>
  events.filter((event) => !Schema.is(FindingSettled)(event))

/**
 * The settlements of `events` whose finding the awaited review recorded in
 * its own `FindingsRecorded`, read from the events alone: none when no
 * attempt awaits its handoff.
 */
export const awaitedReviewSettlements = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<FindingSettled> => {
  const { state } = foldSession(events)
  if (!Schema.is(AwaitingHandoff)(state)) return []
  const recorded = events
    .filter(Schema.is(FindingsRecorded))
    .filter((each) => each.reviewOpId === state.opId)
    .flatMap((each) => each.findings.map((finding) => finding.id))
  return events
    .filter(Schema.is(FindingSettled))
    .filter(
      (settled) =>
        settled.reviewOpId === state.opId &&
        recorded.includes(settled.findingId),
    )
}

/**
 * Whether the state after `events` is ruling 1's, judged without the code
 * that computes settlements (review my95ox2f-f12lh8 F1): a review that
 * asked for changes awaits its correction, none of its findings is
 * overruled, and a finding it recorded has a settlement that the oracle
 * says awaits a review: its change is in `oracleList`, the generator's
 * current change list, or the one worked out by hand. While that review
 * awaits its correction it is the line's last attempt, and its finding's
 * settlement was logged after it, so no review on the line was launched
 * after the change: the settlement cannot be in force, and it awaits a
 * review exactly when it has not lapsed. Where such a settlement exists
 * and no oracle list is given, the check fails.
 */
const settlementOpensReview = (
  events: ReadonlyArray<ProjectEvent>,
  oracleList: Option.Option<ReadonlyArray<OpId>>,
  name: string,
) => {
  const settled = awaitedReviewSettlements(events)
  if (settled.length === 0) return false
  if (Option.isNone(oracleList))
    return expect.unreachable(`${name}: no oracle list for a settlement`)
  const { state } = foldSession(events)
  const overruled =
    Schema.is(AwaitingHandoff)(state) &&
    someFindingOverruled(state.session, state.opId)
  return (
    !overruled &&
    settled.some((each) => oracleList.value.includes(each.changeOpId))
  )
}

/** The commands and the overrules both logs are asked about. */
interface Asked {
  readonly commands: ReturnType<typeof commandsAfter>
  readonly overrules: ReadonlyArray<Overrule>
  readonly exempt: boolean
}

/**
 * What the rules decide after `events` for the commands and the overrules
 * `asked` holds, `judge` judging each `overrule` with `ledger`.
 */
const decidedAfter = (
  events: ReadonlyArray<ProjectEvent>,
  ledger: ReadonlyArray<LedgerEntry>,
  asked: Asked,
  judge: Judge,
) => {
  const { state } = foldSession(events)
  return {
    verdicts: asked.commands.map((command) =>
      asked.exempt && Schema.is(Review)(command)
        ? "exempt"
        : allowed(command, state, good),
    ),
    overrules: overrulesJudged(events, ledger, asked.overrules, judge),
    gate: Option.flatMap(openSessionOf(state), (open) => open.standingGate),
    scheduled: scheduledReviewOf(state),
  }
}

/**
 * A decision as JSON without the state's `settlements`, which a
 * `WrongState` refusal carries inside the state it names: the state's
 * other facts, and every verdict, must be equal.
 */
const comparable = (decided: unknown): string =>
  JSON.stringify(decided, (key, value: unknown) =>
    key === "settlements" ? undefined : value,
  )

/**
 * Checks the state after `events`, named `name`, with `oracleList`, the
 * oracle's current change list there: every decision but an exempt
 * `review`'s equal to the twin's; in ruling 1's state, each `review`
 * refused in the twin, and refused with the settlements only for reasons
 * the twin also gives; each `overrule` judged by `judge` with its own
 * log's ledger. Returns whether some `review` there was allowed with the
 * settlements, the exception taking effect.
 */
export const stateChecked = (
  events: ReadonlyArray<ProjectEvent>,
  name: string,
  oracleList: Option.Option<ReadonlyArray<OpId>>,
  judge: Judge = allowed,
) => {
  const commands = commandsAfter(events)
  const twin = settleTwinOf(events)
  const asked = {
    commands,
    overrules: explicitOverrulesOf(events),
    exempt: settlementOpensReview(events, oracleList, name),
  }
  const decided = comparable(
    decidedAfter(events, ownLedger(events), asked, judge),
  )
  const twinDecided = comparable(
    decidedAfter(twin, ownLedger(twin), asked, judge),
  )
  if (decided !== twinDecided)
    expect(JSON.parse(decided), name).toEqual(JSON.parse(twinDecided))
  if (!asked.exempt) return false
  const opened = commands
    .filter(Schema.is(Review))
    .map((review) => reviewOpened(review, events, twin, name))
  return opened.some((each) => each)
}

/**
 * Whether `review`, refused after `twin` by the state rule, is allowed
 * after `events`. When it is refused there too, the state rule is not
 * among the reasons, and each other reason, without settlements, is one
 * the twin gives, or `TreeChanged`: a review a settlement lets run judges
 * its tree by the accepted set, as one after an overrule does.
 */
const reviewOpened = (
  review: Review,
  events: ReadonlyArray<ProjectEvent>,
  twin: ReadonlyArray<ProjectEvent>,
  name: string,
) => {
  const observed = observedOn(events)
  const settled = allowed(review, foldSession(events).state, observed)
  const without = allowed(review, foldSession(twin).state, observed)
  const twinReasons = Schema.is(Refused)(without) ? without.reasons : []
  expect(twinReasons.some(Schema.is(WrongState)), name).toBe(true)
  if (Schema.is(Refused)(settled))
    settled.reasons.forEach((reason) => {
      expect(Schema.is(WrongState)(reason), name).toBe(false)
      if (!Schema.is(TreeChanged)(reason))
        expect(twinReasons.map(comparable), name).toContain(comparable(reason))
    })
  return Schema.is(Allowed)(settled)
}

/**
 * `good`, its snapshot on the session's current tree after `events`, so
 * that a review's tree rules pass where nothing was edited unlogged, and
 * the verdict turns on the state alone; the same for both logs.
 */
export const observedOn = (
  events: ReadonlyArray<ProjectEvent>,
): CommandChecks =>
  Option.match(
    Option.flatMap(
      openSessionOf(foldSession(events).state),
      (open) => open.currentTree,
    ),
    {
      onNone: () => good,
      onSome: (tree) => ({
        ...good,
        snapshot: new SnapshotObserved({
          check: { tree, passedRawChecks: true, driftPaths: [] },
        }),
      }),
    },
  )
