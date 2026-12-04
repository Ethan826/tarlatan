// The session's line (v0.2.0 design, "The session's line"; dogfood-8b
// owner rulings 3 and 4). A property test runs generated owner actions,
// each chosen among those a separately written reference model allows
// (session-line-model.ts), and after every action compares the line and
// the fold with the model. Claim C5 is checked over the same sequences
// without the model, and the second review's findings 1, 2, 3, 5, 7 and 8
// are named cases, each with the counterexample its row names.
import { describe, expect, it } from "@effect/vitest"
import {
  Arbitrary,
  Array as Arr,
  Effect,
  Match,
  MutableHashSet,
  Option,
  Record as Rec,
  Schema,
} from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Intended, type ProjectEvent, Waived } from "../../src/domain/events.ts"
import { type OpId, type Revision, WaiverId } from "../../src/domain/ids.ts"
import {
  ChangesRequested,
  Crashed,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import {
  BackUp,
  CloseKinds,
  Correct,
  Implement,
  Retry,
  Review,
  SessionClose,
} from "../../src/domain/session.ts"
import {
  AwaitingHandoff,
  OnCurrentLine,
  OpenNoAttempt,
  type OpenSession,
  Rejected,
  type SessionState,
} from "../../src/domain/session-state.ts"
import {
  Allowed,
  type CommandChecks,
  CorrectionsExhausted,
  maxCorrections,
  TreeChanged,
} from "../../src/features/command-rules.ts"
import {
  backUpTargets,
  correctionsCounted,
  currentLine,
  lineOf,
  lineReport,
  type SessionLine,
  supersededAttempts,
} from "../../src/features/session-line.ts"
import { backUpKept, keptSnapshotsIn } from "../../src/features/kept-trees.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { decide, good, ok, refusals } from "./command-fixtures.ts"
import {
  askedFinding,
  attempt,
  backUp,
  batchI,
  ended,
  endedByTheOwner,
  openBatch,
  reReviewBatchI,
  retried,
  reviewTree,
  toAttempt,
  toOpen,
} from "./line-fixtures.ts"
import {
  actionGroupsOf,
  Coverage,
  type Covered,
  initialModel,
  justRetried,
  keptEndIn,
  keptForTarget,
  keptStartIn,
  type Model,
  type ModelAction,
  modelCurrent,
  modelState,
  modelSuperseded,
  modelTargets,
  modelWithdrawn,
} from "./session-line-model.ts"
import { overruled } from "./rulings-fixtures.ts"
import {
  finished,
  intended,
  opened,
  opId,
  rejected,
} from "./session-fixtures.ts"

/** The open session's line; the test fails when none is open. */
const lineIn = (log: ReadonlyArray<ProjectEvent>): SessionLine =>
  Option.getOrElse(lineOf(log), () => expect.unreachable("no open line"))

/** The open session's facts; the test fails when none is open. */
const sessionIn = (log: ReadonlyArray<ProjectEvent>): OpenSession =>
  Option.getOrElse(openSessionOf(foldSession(log).state), () =>
    expect.unreachable("no open session"),
  )

/** The state the log folds to. */
const stateIn = (log: ReadonlyArray<ProjectEvent>): SessionState =>
  foldSession(log).state

/** The attempt the state awaits, if it awaits one. */
const awaitedIn = (state: SessionState) =>
  Schema.is(AwaitingHandoff)(state) ? Option.some(state.opId) : Option.none()

/** The attempt the state rejected, if it is `Rejected`. */
const rejectedIn = (state: SessionState) =>
  Schema.is(Rejected)(state) ? Option.some(state.fromOpId) : Option.none()

/** The state's kind, as the model names it, or the tag of a state the model never reaches. */
const kindOf = (state: SessionState): string =>
  Match.valueTags(state, {
    NoSession: () => "NoSession",
    SessionEnded: () => "SessionEnded",
    OpenNoAttempt: () => "OpenNoAttempt",
    AttemptIncomplete: () => "AttemptIncomplete",
    Interrupted: () => "Interrupted",
    AwaitingHandoff: () => "AwaitingHandoff",
    Rejected: () => "Rejected",
  })

/** The opIds of model attempt numbers. */
const ops = (ns: ReadonlyArray<number>) => Arr.map(ns, opId)

/** Compares the line and the fold of the model's log with the model. */
const agreesWithModel = (model: Model) => {
  const line = lineIn(model.events)
  const state = stateIn(model.events)
  const session = sessionIn(model.events)
  expect(Arr.map(line.attempts, (a) => [a.opId, a.parent])).toEqual(
    Arr.map(model.attempts, (a) => [opId(a.n), Option.map(a.parent, opId)]),
  )
  expect(line.position).toEqual(Option.map(model.position, opId))
  expect(currentLine(line)).toEqual(ops(modelCurrent(model)))
  expect(supersededAttempts(line)).toEqual(ops(modelSuperseded(model)))
  expect(line.withdrawn).toEqual(ops(modelWithdrawn(model)))
  expect(correctionsCounted(line)).toBe(Arr.length(model.counted))
  expect(session.corrections).toBe(Arr.length(model.counted))
  expect(session.reviewedTree).toEqual(model.reviewed)
  expect(backUpTargets(line)).toEqual(modelTargets(model))
  expect(session.backUpTargets).toEqual(modelTargets(model))
  const expected = modelState(model)
  expect(kindOf(state)).toBe(expected.kind)
  expect(awaitedIn(state)).toEqual(Option.map(expected.awaited, opId))
  expect(session.heldRestore).toEqual(model.held)
}

/**
 * Claim C5 without the model: after a `StepRetried`, the state equals the
 * state just before the withdrawn attempt's batch I, apart from the
 * reviewed tree and the armed waivers, with the withdrawn attempts left
 * out of both.
 */
const retryRestores = (before: Model, after: Model) => {
  const withdrawn = lineIn(after.events).withdrawn
  expect(comparable(stateIn(after.events), withdrawn, true)).toEqual(
    comparable(stateIn(before.events), withdrawn, true),
  )
}

/**
 * A state as C5 compares it: its kind, the attempt it awaits or rejected,
 * and the session's facts with the `withdrawn` attempts left out, and the
 * reviewed tree too when `withoutTree`.
 */
const comparable = (
  state: SessionState,
  withdrawn: ReadonlyArray<OpId>,
  withoutTree: boolean,
) => ({
  kind: kindOf(state),
  awaited: awaitedIn(state),
  rejected: rejectedIn(state),
  session: Option.map(openSessionOf(state), (session) => ({
    ...session,
    attempts: Arr.filter(
      session.attempts,
      (a) => !Arr.contains(withdrawn, a.intent.opId),
    ),
    reviewedTree: withoutTree ? Option.none() : session.reviewedTree,
  })),
})

/**
 * One step of a run: the model before it, the action the choice picked
 * (none for the open, or when the state allows nothing) and the model
 * after it.
 */
interface RunStep {
  readonly before: Model
  readonly action: Option.Option<ModelAction>
  readonly model: Model
}

/** The shifts and multipliers of the "lowbias32" 32-bit integer mixer. */
const mixShiftHigh = 16
const mixShiftLow = 15
const mixFirst = 0x7feb352d
const mixSecond = 0x846ca68b

/** The odd constant that sets each step's salt apart (2^32 over the golden ratio). */
const stepSalt = 0x9e3779b9

/**
 * A 32-bit hash of `value`, so that the rolls spread over the weights
 * whatever the generator draws: a biased run draws small or repeated
 * integers (task review finding F1), which taken as they are would pick
 * the first actions again and again.
 */
const mixed = (value: number): number => {
  const first = Math.imul(value ^ (value >>> mixShiftHigh), mixFirst)
  const second = Math.imul(first ^ (first >>> mixShiftLow), mixSecond)
  return (second ^ (second >>> mixShiftHigh)) >>> 0
}

/** The item `roll` lands on when the items take up `weightOf` each, in order; none when they weigh nothing. */
const pickWeighted = <A>(
  items: ReadonlyArray<A>,
  weightOf: (item: A) => number,
  roll: number,
): Option.Option<A> => {
  const bounds = Arr.drop(
    Arr.scan(items, 0, (total, item) => total + weightOf(item)),
    1,
  )
  const total = Option.getOrElse(Arr.last(bounds), () => 0)
  return total === 0
    ? Option.none()
    : Option.flatMap(
        Arr.findFirstIndex(bounds, (bound) => roll % total < bound),
        (index) => Arr.get(items, index),
      )
}

/**
 * The action `choice` picks in `model`: the choice, salted with the length
 * of the log so far, is hashed into a roll that picks a group by weight,
 * and the hash of that roll picks an action of the group by weight.
 */
const chosen = (model: Model, choice: number): Option.Option<ModelAction> => {
  const roll = mixed(choice + Math.imul(Arr.length(model.events), stepSalt))
  return Option.flatMap(
    pickWeighted(actionGroupsOf(model), (it) => it.weight, roll),
    (picked) =>
      pickWeighted(picked.actions, (action) => action.weight, mixed(roll)),
  )
}

/** The step from `previous`'s model that `choice` picks. */
const stepFrom = (previous: RunStep, choice: number): RunStep => {
  const before = previous.model
  const action = chosen(before, choice)
  return {
    before,
    action,
    model: Option.match(action, {
      onNone: () => before,
      onSome: (picked) => picked.apply(before),
    }),
  }
}

/** The steps after each choice, starting from the open session; each choice picks among the model's actions. */
const run = (choices: ReadonlyArray<number>): ReadonlyArray<RunStep> =>
  Arr.scan(
    choices,
    { before: initialModel, action: Option.none(), model: initialModel },
    stepFrom,
  )

/**
 * A generated retry is one the command can append (task review finding
 * F2): the rules allow `retry` in the log before it, given the attempt's
 * `SnapshotKept(KeptAtStart)` read from that log, so a sequence the
 * command would refuse with `NoKeptStart` fails here.
 */
const retryAllowed = (step: RunStep) =>
  Option.match(
    Option.flatMap(step.action, (action) => action.retried),
    {
      onNone: () => undefined,
      onSome: (n) => {
        const checks = {
          ...good,
          keptStart: keptStartIn(step.before.events, opId(n)),
        }
        expect(decide(new Retry(), step.before.events, checks)).toEqual(ok)
      },
    },
  )

/**
 * A generated back-up is one the command can append (dogfood-8c task,
 * "Tests"): the rules allow `back-up` with its target and keep-count in
 * the log before it, given the kept tree read from that log by the model
 * (`keptForTarget`), so rules whose targets differ from the line's fail
 * here; and Features' own lookup of that tree, which Program passes to the
 * rules, finds the same snapshot. A rerun of a held back-up is checked the
 * same way.
 */
const backUpAllowed = (step: RunStep) =>
  Option.match(
    Option.flatMap(step.action, (action) => action.backedUp),
    {
      onNone: () => undefined,
      onSome: (request) => {
        const log = step.before.events
        const kept = keptForTarget(step.before, request.target)
        const command = new BackUp({
          target: request.target,
          keepCount: request.keepCount,
        })
        expect(decide(command, log, { ...good, keptTarget: kept })).toEqual(ok)
        expect(
          backUpKept(sessionIn(log), request.target, keptSnapshotsIn(log)),
        ).toEqual(kept)
      },
    },
  )

/** The command that launches `role`. */
const launchCommandOf = (role: Role) =>
  role === Roles.Implementer
    ? new Implement()
    : role === Roles.Reviewer
      ? new Review()
      : new Correct()

/** The events `step`'s action appended. */
const appendedBy = (step: RunStep) =>
  Arr.drop(step.model.events, Arr.length(step.before.events))

/**
 * The checks a launch on `worktree` passes, as Program observes them:
 * every prerequisite met, the launched provider, and a snapshot of the
 * model's work tree that passes the raw checks. The snapshot is the work
 * tree's, not the reviewed tree (owner finding F3), so a correction after
 * a back-up to a review whose kept end differs from the tree it reviewed
 * is refused with `TreeChanged` and fails here.
 */
const launchChecks = (worktree: Revision, intent: Intended): CommandChecks => ({
  ...good,
  provider: intent.client,
  snapshot: Option.some({ tree: worktree, passedRawChecks: true }),
})

/**
 * A generated launch is one tarlatan's commands write (owner finding F2):
 * the rules allow it in the log before it; its `Intended` records the
 * round Program decides from the corrections counted before it (0 for the
 * implementation, the count for a review, the count plus one for a
 * correction); and a Codex review, which the policy admits only with a
 * waiver, names the waiver its own batch W armed, with none armed before.
 */
const launchFaithful = (step: RunStep) => {
  Arr.forEach(Arr.filter(appendedBy(step), Schema.is(Intended)), (intent) => {
    launchedAsProductionDoes(step, intent)
  })
}

/** The checks of {@link launchFaithful} for one `Intended` that `step` appended. */
const launchedAsProductionDoes = (step: RunStep, intent: Intended) => {
  const log = step.before.events
  const { role, round } = intent.step
  expect(
    Schema.is(Allowed)(
      decide(
        launchCommandOf(role),
        log,
        launchChecks(step.before.worktree, intent),
      ),
    ),
  ).toBe(true)
  expect(launchedTree(step.model.events, intent)).toEqual(
    Option.some(step.before.worktree),
  )
  reviewKeptReadOnly(step, intent)
  const counted = sessionIn(log).corrections
  expect(round).toBe(
    role === Roles.Implementer
      ? 0
      : role === Roles.Reviewer
        ? counted
        : counted + 1,
  )
  expect(Option.isSome(intent.waiverId)).toBe(role === Roles.Reviewer)
  expect(foldSession(log).armedWaivers[Clients.Codex]).toEqual(Option.none())
  expect(
    foldSession(eventsBefore(step.model.events, intent)).armedWaivers[
      intent.client
    ],
  ).toEqual(intent.waiverId)
}

/** The tree the attempt `intent` launched kept as its start in `log`, if kept. */
const launchedTree = (
  log: ReadonlyArray<ProjectEvent>,
  intent: Intended,
): Option.Option<Revision> =>
  Option.map(keptStartIn(log, intent.opId), (kept) => kept.tree)

/**
 * A review is read-only (owner finding F3): when the review `intent`
 * launched finished, its kept end is the tree it started on, so a back-up
 * to it restores the tree it reviewed. Other roles are not checked.
 */
const reviewKeptReadOnly = (step: RunStep, intent: Intended) =>
  Option.match(
    Option.filter(
      keptEndIn(step.model.events, intent.opId),
      () => intent.step.role === Roles.Reviewer,
    ),
    {
      onNone: () => undefined,
      onSome: (kept) => {
        expect(Option.some(kept.tree)).toEqual(
          launchedTree(step.model.events, intent),
        )
      },
    },
  )

/** The events of `log` before `event`. */
const eventsBefore = (log: ReadonlyArray<ProjectEvent>, event: ProjectEvent) =>
  Arr.take(
    log,
    Option.getOrElse(
      Arr.findFirstIndex(log, (it) => it === event),
      () => Arr.length(log),
    ),
  )

/** The model just before attempt `n` launched: the last with fewer than `n` attempts. */
const beforeLaunch = (models: ReadonlyArray<Model>, n: number) =>
  Arr.findLast(models, (model) => Arr.length(model.attempts) < n)

/** The largest action choice the generator draws. */
const maxChoice = 1_000_000

/** The fewest and the most actions in one generated sequence (the task: at most 24). */
const minActions = 16
const maxActions = 24

/** The property's fixed run: 40 sequences from a fixed seed. */
const runs = 40
const seed = 20261129

/** The generated sequences of choices, each picking one action the model allows. */
const choicesArbitrary = Arbitrary.array(
  Arbitrary.schema(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: maxChoice })),
  ),
  { minLength: minActions, maxLength: maxActions },
)

/** Checks one generated sequence against the model, and C5 after each retry that restored. */
const agreesAlong = (steps: ReadonlyArray<RunStep>) => {
  const models = Arr.map(steps, (step) => step.model)
  Arr.forEach(steps, retryAllowed)
  Arr.forEach(steps, backUpAllowed)
  Arr.forEach(steps, launchFaithful)
  Arr.forEach(models, agreesWithModel)
  Arr.forEach(models, (model, index) =>
    Option.match(justRetried(model), {
      onNone: () => undefined,
      onSome: (retriedEvent) => {
        const n = Option.getOrElse(
          Arr.findFirstIndex(
            model.attempts,
            (a) => opId(a.n) === retriedEvent.endedOpId,
          ),
          () => expect.unreachable("withdrawn attempt not in the model"),
        )
        const before = Option.getOrElse(
          beforeLaunch(Arr.take(models, index), n + 1),
          () => expect.unreachable("no model before the launch"),
        )
        retryRestores(before, model)
      },
    }),
  )
}

/** What the steps' actions cover. */
const coveredBy = (steps: ReadonlyArray<RunStep>): ReadonlyArray<Covered> =>
  Arr.flatMap(steps, (step) =>
    Option.match(step.action, {
      onNone: () => [],
      onSome: (action) => action.covers,
    }),
  )

/** Checks one generated sequence against the model. */
const checkedRun = (choices: ReadonlyArray<number>) => {
  agreesAlong(run(choices))
  return true
}

/** The property's input, as `it.prop` builds it from `{ choices }`. */
const propertyInput = Arbitrary.all({ choices: choicesArbitrary })

/**
 * What the property's fixed run covers: the same input, runs and seed as
 * the property, checked again here with a property that only records what
 * each sequence covers into a set this run owns, so the result does not
 * depend on the order or the filter the tests run under (task review
 * finding F5).
 */
const coverageOfFixedRun = Effect.gen(function* () {
  const covered = MutableHashSet.empty<Covered>()
  const result = yield* Arbitrary.checkEffect(
    propertyInput,
    recordingInto(covered),
    { runs, seed },
  )
  return { result, covered }
})

/** The kinds of action in {@link Coverage} that `covered` lacks. */
const missingFrom = (covered: MutableHashSet.MutableHashSet<Covered>) =>
  Arr.filter(Rec.values(Coverage), (kind) => !MutableHashSet.has(covered, kind))

/** A property that adds what each sequence's actions cover to `covered`, and always holds. */
const recordingInto =
  (covered: MutableHashSet.MutableHashSet<Covered>) =>
  ({ choices }: { readonly choices: ReadonlyArray<number> }) => {
    Arr.forEach(coveredBy(run(choices)), (kind) =>
      MutableHashSet.add(covered, kind),
    )
    return true
  }

describe("the session line against a reference model", () => {
  it.prop(
    "matches the model's parents, position, lines, corrections, reviewed tree, targets, state and hold after every action",
    { choices: choicesArbitrary },
    ({ choices }) => checkedRun(choices),
    { arbitrary: { runs, seed } },
  )

  // A property over sequences that never reach a correction, a retry of
  // one or a back-up past one would pass without testing them (task
  // review finding F1); this test regenerates the property's sequences
  // itself, so it holds when run alone (finding F5).
  it.effect(
    "covers, over the property's fixed run, every kind of action in Coverage",
    () =>
      Effect.map(coverageOfFixedRun, ({ result, covered }) => {
        expect(result).toEqual({ _tag: "Passed", runs, discards: 0 })
        expect(missingFrom(covered)).toEqual([])
      }),
  )
})

const implemented = [
  ...openBatch,
  ...attempt(1, Roles.Implementer, Option.none(), new Success()),
]
const firstReview = [
  ...implemented,
  ...attempt(2, Roles.Reviewer, Option.some(1), new ChangesRequested()),
]
const firstCorrection = [
  ...firstReview,
  ...attempt(3, Roles.Corrector, Option.some(2), new Success()),
]
const secondReview = [
  ...firstCorrection,
  ...attempt(4, Roles.Reviewer, Option.some(3), new ChangesRequested()),
]
const secondCorrection = [
  ...secondReview,
  ...attempt(5, Roles.Corrector, Option.some(4), new Success()),
]
const thirdReview = [
  ...secondCorrection,
  ...attempt(6, Roles.Reviewer, Option.some(5), new ChangesRequested()),
]

describe("the line's named cases (second review)", () => {
  it("finding 1: a back-up to an earlier review sets the reviewed tree to that review's, and correct is decided on it", () => {
    const log = [...secondReview, ...backUp(toAttempt(2))]
    expect(reviewTree(2)).not.toEqual(reviewTree(4))
    expect(sessionIn(secondReview).reviewedTree).toEqual(
      Option.some(reviewTree(4)),
    )
    expect(sessionIn(log).reviewedTree).toEqual(Option.some(reviewTree(2)))
    const on = (tree: Revision) => ({
      ...good,
      snapshot: Option.some({ tree, passedRawChecks: true }),
    })
    expect(decide(new Correct(), log, on(reviewTree(2)))).toEqual(ok)
    expect(refusals(new Correct(), log, on(reviewTree(4)))).toEqual([
      new TreeChanged({
        reviewed: Option.some(reviewTree(2)),
        current: reviewTree(4),
      }),
    ])
  })

  it("finding 2: a superseded attempt is not a target after the line branches", () => {
    const branched = [
      ...secondReview,
      ...backUp(toAttempt(2)),
      ...attempt(5, Roles.Corrector, Option.some(2), new Success()),
      ...attempt(6, Roles.Reviewer, Option.some(5), new ChangesRequested()),
    ]
    const line = lineIn(branched)
    expect(supersededAttempts(line)).toEqual([opId(3), opId(4)])
    expect(backUpTargets(line)).toEqual([
      toOpen,
      toAttempt(1),
      toAttempt(2),
      toAttempt(5),
      toAttempt(6),
    ])
  })

  it("finding 3: with mixed keep-count, the first back-up that supersedes a correction decides its count", () => {
    const keepThenRefund = [
      ...thirdReview,
      ...backUp(toAttempt(4), true),
      ...backUp(toAttempt(2), false),
    ]
    const refundThenKeep = [
      ...thirdReview,
      ...backUp(toAttempt(4), false),
      ...backUp(toAttempt(2), true),
    ]
    expect(
      sessionIn([...thirdReview, ...backUp(toAttempt(4), true)]).corrections,
    ).toBe(2)
    expect(sessionIn(keepThenRefund).corrections).toBe(1)
    expect(sessionIn(refundThenKeep).corrections).toBe(1)
    expect(lineIn(keepThenRefund).keptCounted).toEqual([opId(5)])
    expect(lineIn(refundThenKeep).keptCounted).toEqual([opId(3)])
  })

  it("finding 5: close --finished after overrules is refused for an unusable review, and allowed back on the overruled one", () => {
    const overruledReview = [...firstReview, ...overruled(2, askedFinding, 1)]
    const onTree = {
      ...good,
      snapshot: Option.some({ tree: reviewTree(2), passedRawChecks: true }),
    }
    // The review runs again on the reviewed tree, as the rules require
    // after an overrule, so the close below is refused for the unusable
    // review alone, never for a changed tree.
    expect(decide(new Review(), overruledReview, onTree)).toEqual(ok)
    const unusable = [
      ...overruledReview,
      ...reReviewBatchI(3, 2),
      ...ended(3, Roles.Reviewer, new Unclassified()),
    ]
    expect(sessionIn(unusable).reviewedTree).toEqual(Option.some(reviewTree(2)))
    const finish = new SessionClose({ how: CloseKinds.Finished })
    expect(refusals(finish, unusable, onTree)).toMatchObject([
      { _tag: "WrongState" },
    ])
    expect(
      decide(finish, [...unusable, ...backUp(toAttempt(2))], onTree),
    ).toEqual(ok)
  })

  it("finding 7: after a back-up to an earlier review at the limit, the close and correct are decided on that review", () => {
    const overruledFirst = [...secondReview, ...overruled(4, askedFinding, 1)]
    const atLimit = [
      ...overruledFirst,
      ...attempt(5, Roles.Corrector, Option.some(4), new Success()),
      ...attempt(6, Roles.Reviewer, Option.some(5), new ChangesRequested()),
    ]
    const unconverged = new SessionClose({ how: CloseKinds.Unconverged })
    expect(decide(unconverged, atLimit)).toEqual(ok)
    const backedUp = [...atLimit, ...backUp(toAttempt(4), true)]
    expect(sessionIn(backedUp).corrections).toBe(2)
    expect(refusals(unconverged, backedUp)).toMatchObject([
      { _tag: "WrongState" },
    ])
    const onTree = {
      ...good,
      snapshot: Option.some({ tree: reviewTree(4), passedRawChecks: true }),
    }
    expect(refusals(new Correct(), backedUp, onTree)).toEqual([
      new CorrectionsExhausted({ corrections: 2, limit: 2 }),
    ])
    expect(
      decide(new SessionClose({ how: CloseKinds.Finished }), backedUp, onTree),
    ).toEqual(ok)
  })

  it("finding 8: the targets are the usable finished attempts on the current line and the open, never an unusable or superseded one", () => {
    const crashed = [
      ...firstReview,
      ...attempt(
        3,
        Roles.Corrector,
        Option.some(2),
        new Crashed({ signal: "SIGKILL" }),
      ),
    ]
    expect(backUpTargets(lineIn(crashed))).toEqual([
      toOpen,
      toAttempt(1),
      toAttempt(2),
    ])
    const again = [
      ...crashed,
      ...backUp(toAttempt(2)),
      ...attempt(4, Roles.Corrector, Option.some(2), new Success()),
    ]
    expect(backUpTargets(lineIn(again))).toEqual([
      toOpen,
      toAttempt(1),
      toAttempt(2),
      toAttempt(4),
    ])
  })
})

describe("back-up's count, rejections and round numbers", () => {
  it("refunds the corrections a back-up supersedes, and keeps them with keep-count", () => {
    expect(sessionIn(secondReview).corrections).toBe(1)
    expect(
      sessionIn([...secondReview, ...backUp(toAttempt(2))]).corrections,
    ).toBe(0)
    expect(
      sessionIn([...secondReview, ...backUp(toAttempt(2), true)]).corrections,
    ).toBe(1)
    expect(sessionIn([...secondReview, ...backUp(toOpen)]).corrections).toBe(0)
  })

  it("clears a rejection of the target and of a later attempt", () => {
    const targetRejected = [...firstReview, rejected(2)]
    expect(rejectedIn(stateIn(targetRejected))).toEqual(Option.some(opId(2)))
    expect(
      awaitedIn(stateIn([...targetRejected, ...backUp(toAttempt(2))])),
    ).toEqual(Option.some(opId(2)))
    const laterRejected = [...firstCorrection, rejected(3)]
    expect(rejectedIn(stateIn(laterRejected))).toEqual(Option.some(opId(3)))
    expect(
      awaitedIn(stateIn([...laterRejected, ...backUp(toAttempt(2))])),
    ).toEqual(Option.some(opId(2)))
    expect(stateIn([...laterRejected, ...backUp(toOpen)])).toBeInstanceOf(
      OpenNoAttempt,
    )
  })

  it("repeats a round number after a refund: the next correction's round is the corrections counted plus one", () => {
    const roundOf = (log: ReadonlyArray<ProjectEvent>) =>
      sessionIn(log).corrections + 1
    expect(roundOf(firstReview)).toBe(1)
    expect(roundOf(secondReview)).toBe(2)
    expect(roundOf([...secondReview, ...backUp(toAttempt(2))])).toBe(1)
  })
})

/** The length of the unbranched chain the report is timed over. */
const longChain = 2_000

describe("the line over a long chain (task review finding F5)", () => {
  // Under the old report, which walked the line again for every attempt
  // and copied it at every parent, 600 attempts took about 3 seconds and
  // this chain would take minutes, past the test's timeout.
  it("reports every attempt of a 2,000-attempt chain on the current line, walking the line once", () => {
    const log = [
      opened(),
      ...Arr.flatMap(Arr.range(1, longChain), (n) => [
        intended(n),
        finished(n, new Success()),
      ]),
    ]
    const report = lineReport(lineIn(log), maxCorrections)
    expect(Arr.length(report.attempts)).toBe(longChain)
    expect(
      Arr.every(report.attempts, (shown) =>
        Schema.is(OnCurrentLine)(shown.standing),
      ),
    ).toBe(true)
    expect(report.position).toEqual(Option.some(opId(longChain)))
  })
})

describe("retry's effect on the fold", () => {
  /** A correction, attempt 3, launched with waiver w-1, ended by the owner. */
  const waivedCorrection = (() => {
    const plain = intended(3, Roles.Corrector)
    const withWaiver = new Intended({
      opId: plain.opId,
      tranche: plain.tranche,
      step: plain.step,
      baseRevision: plain.baseRevision,
      grantId: plain.grantId,
      client: plain.client,
      waiverId: Option.some(WaiverId.make("w-1")),
    })
    return [
      ...firstReview,
      new Waived({ provider: Clients.Claude, waiverId: WaiverId.make("w-1") }),
      ...Arr.map(batchI(3, Roles.Corrector, Option.some(2)), (event) =>
        Schema.is(Intended)(event) ? withWaiver : event,
      ),
      ...endedByTheOwner(3),
    ]
  })()

  it("counts a retried correction once and does not re-arm its waiver", () => {
    expect(sessionIn(waivedCorrection).corrections).toBe(1)
    const afterRetry = [...waivedCorrection, ...retried(3)]
    expect(sessionIn(afterRetry).corrections).toBe(0)
    expect(foldSession(afterRetry).armedWaivers[Clients.Claude]).toEqual(
      Option.none(),
    )
    const relaunched = [
      ...afterRetry,
      ...attempt(4, Roles.Corrector, Option.some(2), new Success()),
    ]
    expect(sessionIn(relaunched).corrections).toBe(1)
  })

  it("C5: returns a retried correction's session to the state before its batch I, apart from the reviewed tree and waivers", () => {
    const before = stateIn(firstReview)
    const ended = [
      ...firstReview,
      ...batchI(3, Roles.Corrector, Option.some(2)),
      ...endedByTheOwner(3),
    ]
    expect(sessionIn(ended).corrections).toBe(1)
    const after = stateIn([...ended, ...retried(3)])
    expect(comparable(after, [opId(3)], false)).toEqual(
      comparable(before, [opId(3)], false),
    )
    expect(awaitedIn(after)).toEqual(Option.some(opId(2)))
  })
})
