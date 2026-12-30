// The commands the overrule elsewhere's property judges at each point
// (dogfood-55 fact 4; coordinator ruling R5 on review my6kbe5p-e48kp6
// F3): every member of the session command union but `Overrule`, not only
// what `next` lists, each with one fixed set of arguments for each variant
// whose rule differs (coordinator ruling R10 on review my6l8y1u-5lgh21
// F2: every field value a rule branches on):
// - `implement` and `correct`: `--client` none, Claude or Codex, each with
//   no `--reason` and a reason that is a `ChangeNote`, and each client with
//   one that is not (`editingRefusals`: departed or not, reason none, valid
//   or, read only on a departure, invalid);
// - `review`: the same client and reason values with no `--scope`, and
//   each scope with and without a reason (`departureRefusals`: departed by
//   client or by scope, the reason, and `since-last`'s reviewed tree);
// - `step ended`: the last intent's op and grant, its op with another
//   grant, and an op no intent names (`NotIncomplete`, `WrongGrant`);
// - `session close`: each kind, and `--finished` without the gate
//   (`closeGate`, the close exemptions);
// - `ruling add`: no `--supersedes`, one naming the ruling the last
//   overrule elsewhere cites, one naming no ruling, and one naming the
//   last ruling already superseded (`supersedable`; review my6mm57i-qdhfyb
//   F1);
// - `rounds grant`: 1, and a count past the safe limit (`exactLimit`);
// - `back-up`: to the open, to the last overrule elsewhere's review, to
//   an attempt not in the log and to a held back-up's target, each with
//   and without `--keep-count`;
// - `check`: with and without `--again`.
// `session open`, `retry`, `task review`, `task ruling`, `change`, `check
// waive`, `status` and `reject` have no field a rule reads, and run once.
// The arguments that name a ruling, a review or an attempt are read from
// the log with its overrules elsewhere, and the same commands are judged on
// its twin.
import { Array as Arr, Option, Schema } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { FindingOverruledElsewhere, Intended } from "../../src/domain/events.ts"
import { GrantId, OpId, RulingId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  type ReviewScope,
  ReviewScopes,
} from "../../src/domain/review-scope.ts"
import {
  AddRuling,
  AddTaskRuling,
  BackUp,
  BackUpToAttempt,
  BackUpToOpen,
  type BackUpTarget,
  GrantRounds,
  LogChange,
  Retry,
  RunCheck,
  TaskReview,
  WaiveCheck,
} from "../../src/domain/session-commands.ts"
import {
  CloseKinds,
  Correct,
  Implement,
  Reject,
  Review,
  type SessionCommand,
  SessionClose,
  SessionOpen,
  Status,
  StepEnded,
} from "../../src/domain/session.ts"
import { heldBackUpOf, supersededRulingOf } from "./overrule-elsewhere-cases.ts"

/** The ruling `ruling add --supersedes` names when no overrule cites one. */
const firstRuling = RulingId.make("R1")

/** The last overrule elsewhere in `events`, if any. */
export const lastElsewhereOf = (
  events: ReadonlyArray<ProjectEvent>,
): Option.Option<FindingOverruledElsewhere> =>
  Arr.findLast(events, Schema.is(FindingOverruledElsewhere))

/** A ruling no log of the property holds. */
const unknownRuling = RulingId.make("R9999")

/** An attempt no log of the property holds. */
const unknownOp = OpId.make("op-999")

/**
 * `ruling add`: no `--supersedes`, one of a cited ruling, one unknown, and
 * one of the last ruling already superseded, when there is one (review
 * my6mm57i-qdhfyb F1).
 */
const rulingAdds = (events: ReadonlyArray<ProjectEvent>) => [
  ...Option.toArray(
    Option.map(
      supersededRulingOf(events),
      (superseded) => new AddRuling({ supersedes: Option.some(superseded) }),
    ),
  ),
  new AddRuling({ supersedes: Option.none() }),
  new AddRuling({
    supersedes: Option.some(
      Option.match(lastElsewhereOf(events), {
        onNone: () => firstRuling,
        onSome: (overrule) => overrule.rulingId,
      }),
    ),
  }),
  new AddRuling({ supersedes: Option.some(unknownRuling) }),
]

/** No `--reason`, and a reason that is a `ChangeNote`. */
const reasonValues: ReadonlyArray<Option.Option<string>> = [
  Option.none(),
  Option.some("a second client"),
]

/** A reason that is no `ChangeNote`, read only with a departure. */
const notANote = Option.some("two\nlines")

/**
 * No `--client`, with each reason; each client with each reason and with
 * one that is no note, which the rule reads only when the client departs.
 */
const departures: ReadonlyArray<{
  readonly client: Option.Option<Client>
  readonly reason: Option.Option<string>
}> = [
  ...reasonValues.map((reason) => ({ client: Option.none(), reason })),
  ...Object.values(Clients).flatMap((client) =>
    [...reasonValues, notANote].map((reason) => ({
      client: Option.some(client),
      reason,
    })),
  ),
]

/** `implement` and `correct` with each client and reason. */
const editingLaunches = departures.flatMap((flags) => [
  new Implement(flags),
  new Correct(flags),
])

/** Each `--scope` given, with no reason and with a `ChangeNote`. */
const scopeDepartures = Arr.flatMap(
  Object.values(ReviewScopes),
  (scope: ReviewScope) =>
    reasonValues.map((reason) => ({
      scope: Option.some(scope),
      reason,
    })),
)

/** `back-up` to `target`, with and without `--keep-count`. */
const backUps = (target: BackUpTarget) => [
  new BackUp({ target, keepCount: false }),
  new BackUp({ target, keepCount: true }),
]

/**
 * The back-up targets: the open, the last overrule's review, an attempt
 * not in the log, and the held back-up's target, so its second run is
 * judged with either `--keep-count` (review my6mm57i-qdhfyb F1).
 */
const backUpTargets = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<BackUpTarget> => [
  ...Option.toArray(Option.map(heldBackUpOf(events), (held) => held.target)),
  new BackUpToOpen(),
  ...Option.toArray(
    Option.map(
      lastElsewhereOf(events),
      (overrule) => new BackUpToAttempt({ opId: overrule.reviewOpId }),
    ),
  ),
  new BackUpToAttempt({ opId: unknownOp }),
]

/**
 * `review` with each client and reason and no scope, and with each scope
 * and no client.
 */
const reviews = [
  ...departures.map((flags) => new Review(flags)),
  ...scopeDepartures.map((flags) => new Review(flags)),
]

/** Every close: each kind, and `--finished` without the gate. */
const closes = [
  ...Object.values(CloseKinds).map((how) => new SessionClose({ how })),
  new SessionClose({ how: CloseKinds.Finished, withoutGate: true }),
]

/** A grant no session's own grants name. */
const otherGrant = GrantId.make("g-other")

/**
 * `step ended` of the last attempt's intent, when there is one, with its
 * grant and with another; and of an attempt not in the log.
 */
const stepEnds = (events: ReadonlyArray<ProjectEvent>) => [
  ...Option.toArray(Arr.findLast(events, Schema.is(Intended))).flatMap(
    (intent) => [
      new StepEnded({ opId: intent.opId, grantId: intent.grantId }),
      new StepEnded({ opId: intent.opId, grantId: otherGrant }),
    ],
  ),
  new StepEnded({ opId: unknownOp, grantId: otherGrant }),
]

/** The commands judged after `events` (see the module comment). */
export const commandsAfter = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<SessionCommand> => [
  new Status(),
  new SessionOpen({}),
  ...editingLaunches,
  ...reviews,
  new Reject(),
  ...stepEnds(events),
  ...closes,
  ...rulingAdds(events),
  new GrantRounds({ count: 1 }),
  new GrantRounds({ count: Number.MAX_SAFE_INTEGER }),
  new Retry(),
  ...backUpTargets(events).flatMap(backUps),
  new TaskReview(),
  new AddTaskRuling(),
  new LogChange(),
  new RunCheck({ again: false }),
  new RunCheck({ again: true }),
  new WaiveCheck(),
]
