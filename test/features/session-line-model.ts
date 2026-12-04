// A reference model of the session's line (v0.2.0 design, "The session's
// line"; dogfood-8b owner ruling 3), written apart from
// src/features/session-line.ts and in another style: it tracks the
// position, the corrections counted and the reviewed tree as running
// values that each owner action updates, and snapshots the reviewed tree
// when an attempt starts and finishes, instead of deriving them from the
// log. It also decides which actions tarlatan's rules allow in each state
// and appends the events those commands append, the kept snapshots among
// them, so the property test generates only logs tarlatan writes (owner
// ruling of 2026-11-28): a retry or a back-up is offered only with the
// kept tree it restores, and its request carries that tree and digest.
import { Array as Arr, Formatter, Option, Schema } from "effect"
import {
  BackUpRequested,
  type BackUpTarget,
  BackUpToOpen,
  type ProjectEvent,
  RetryRequested,
  RoundsGranted,
  SnapshotKept,
  StepRetried,
} from "../../src/domain/events.ts"
import type { OpId, Revision } from "../../src/domain/ids.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptPoint,
} from "../../src/domain/kept-snapshots.ts"
import {
  ChangesRequested,
  Crashed,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import type { HeldRestore, HeldResult } from "../../src/domain/session-state.ts"
import { maxCorrections } from "../../src/features/command-rules.ts"
import {
  backedUp,
  backUpIncomplete,
  admittedLaunch,
  backUpUnverified,
  ended,
  endedByTheOwner,
  attemptEndTree,
  keptAtEnd,
  openBatch,
  openTree,
  retryIncomplete,
  retryUnverified,
  stepRetried,
  toAttempt,
  toOpen,
} from "./line-fixtures.ts"
import { opId, rejected, sessionId } from "./session-fixtures.ts"

/** One attempt in the model. */
export interface ModelAttempt {
  readonly n: number
  readonly role: Role
  /** The attempt awaiting handoff when this one launched; none for the open. */
  readonly parent: Option.Option<number>
  /** Its outcome once it finished; none while it runs or after the owner ended it. */
  readonly outcome: Option.Option<StepOutcome>
  /** Whether a retry withdrew it. */
  readonly withdrawn: boolean
  /** The model's reviewed tree just before this attempt launched. */
  readonly reviewedBefore: Option.Option<Revision>
  /** The model's reviewed tree when this attempt finished. */
  readonly reviewedAt: Option.Option<Revision>
}

/** The model's state after some owner actions. */
export interface Model {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly attempts: ReadonlyArray<ModelAttempt>
  readonly position: Option.Option<number>
  readonly rejected: boolean
  readonly grants: number
  /** The corrector attempts the limit counts, in launch order. */
  readonly counted: ReadonlyArray<number>
  readonly reviewed: Option.Option<Revision>
  readonly held: Option.Option<HeldRestore>
  /**
   * The tree in the work tree: the open tree at first, then the tree each
   * finished attempt leaves, or the kept tree a completed restore puts
   * back. An attempt the owner ended leaves it as it was, since no launch
   * runs before its retry restores the attempt's start.
   */
  readonly worktree: Revision
}

/**
 * A session just opened: `SessionOpened`, the open tree kept and the
 * tranche's `Approved`, the one batch `session open` appends. Each finish
 * appends its batch F as the review command does, with a usable review's
 * `FindingsRecorded` ({@link ended}).
 */
export const initialModel: Model = {
  events: openBatch,
  attempts: [],
  position: Option.none(),
  rejected: false,
  grants: 0,
  counted: [],
  reviewed: Option.none(),
  held: Option.none(),
  worktree: openTree,
}

/**
 * What the property test must see at least once over its fixed run (task
 * review findings F1 and F2 of two rounds), so that it cannot pass without
 * exercising these actions. A back-up covers a correction only when it
 * completes and supersedes a corrector attempt on the current line; a
 * retry of a correction only when it restores.
 */
export const Coverage = {
  Correction: "a correction launched",
  ChangesRequested: "a review asking for changes",
  Rejection: "a rejection",
  RetryCompleted: "a retry that restored",
  CorrectionRetried: "a retry of a correction that restored",
  RetryRerun: "the rerun of a held retry",
  BackUpKeptCorrection:
    "a back-up keeping the count of a correction it superseded",
  BackUpRefundedCorrection: "a back-up refunding a correction it superseded",
  BackUpRerun: "the rerun of a held back-up",
} as const

/** One of the actions the property test must cover. */
export type Covered = (typeof Coverage)[keyof typeof Coverage]

/**
 * One action the model allows: a name for failure messages, what it
 * covers, its weight among the actions of its group, the attempt it
 * retries if it is a retry (so the test can ask the rules whether
 * `retry` is allowed there), the back-up request it makes or reruns if it
 * is a back-up (so the test can ask the same of `back-up`, dogfood-8c),
 * and its effect.
 */
export interface ModelAction {
  readonly name: string
  readonly covers: ReadonlyArray<Covered>
  readonly weight: number
  readonly retried: Option.Option<number>
  readonly backedUp: Option.Option<BackUpRequested>
  readonly apply: (model: Model) => Model
}

/** A group of actions and its weight among the groups the state allows. */
export interface ActionGroup {
  readonly weight: number
  readonly actions: ReadonlyArray<ModelAction>
}

/**
 * The relative weights the test picks with (task review finding F1): the
 * launches outweigh the rest and a review asks for changes most often, so
 * that the generated sequences reach corrections, and retries and
 * back-ups past them; a restore completes more often than it is held.
 */
export const Weights = {
  launchGroup: 6,
  rejectGroup: 1,
  grantGroup: 1,
  backUpGroup: 3,
  restoreGroup: 1,
  success: 4,
  changesAsked: 6,
  reviewClean: 1,
  unusable: 1,
  endedByOwner: 2,
  restored: 3,
  heldResult: 1,
} as const

/** The state's kind as the model sees it. */
export type ModelKind =
  "Interrupted" | "Rejected" | "OpenNoAttempt" | "AwaitingHandoff"

/** The attempt n of the model. */
const attemptN = (model: Model, n: number): Option.Option<ModelAttempt> =>
  Arr.findFirst(model.attempts, (a) => a.n === n)

/** The model's attempt whose opId is `id`. */
const attemptWith = (model: Model, id: OpId): Option.Option<ModelAttempt> =>
  Arr.findFirst(model.attempts, (a) => opId(a.n) === id)

/** Replaces attempt n with `change` applied. */
const changed = (
  model: Model,
  n: number,
  change: (a: ModelAttempt) => ModelAttempt,
): ReadonlyArray<ModelAttempt> =>
  Arr.map(model.attempts, (a) => (a.n === n ? change(a) : a))

/** Whether the attempt finished. */
const isDone = (a: ModelAttempt): boolean => Option.isSome(a.outcome)

/** Whether the attempt runs or was ended by the owner, and was not withdrawn. */
const isPending = (a: ModelAttempt): boolean =>
  Option.isNone(a.outcome) && !a.withdrawn

/** Whether the attempt is a correction. */
const isCorrection = (a: ModelAttempt): boolean => a.role === Roles.Corrector

/** The chain of parents from `point` back to the open, oldest first. */
export const chainOf = (
  model: Model,
  point: Option.Option<number>,
): ReadonlyArray<number> =>
  Option.match(point, {
    onNone: () => [],
    onSome: (n) =>
      Arr.append(
        chainOf(
          model,
          Option.flatMap(attemptN(model, n), (a) => a.parent),
        ),
        n,
      ),
  })

/** The current line: the chain from the position. */
export const modelCurrent = (model: Model): ReadonlyArray<number> =>
  chainOf(model, model.position)

/** The finished attempts off the current line, in launch order. */
export const modelSuperseded = (model: Model): ReadonlyArray<number> =>
  Arr.map(
    Arr.filter(
      model.attempts,
      (a) => isDone(a) && !Arr.contains(modelCurrent(model), a.n),
    ),
    (a) => a.n,
  )

/** The withdrawn attempts, in launch order. */
export const modelWithdrawn = (model: Model): ReadonlyArray<number> =>
  Arr.map(
    Arr.filter(model.attempts, (a) => a.withdrawn),
    (a) => a.n,
  )

/** The attempt that runs or was ended, if any. */
const pending = (model: Model): Option.Option<ModelAttempt> =>
  Arr.findFirst(model.attempts, isPending)

/** Whether a finished attempt is usable: any success, or a review asking for changes. */
const isUsable = (a: ModelAttempt): boolean =>
  Option.exists(
    a.outcome,
    (outcome) =>
      Schema.is(Success)(outcome) ||
      (a.role === Roles.Reviewer && Schema.is(ChangesRequested)(outcome)),
  )

/** Whether the attempt is a review that asked for changes. */
const askedForChanges = (a: ModelAttempt): boolean =>
  a.role === Roles.Reviewer &&
  Option.exists(a.outcome, Schema.is(ChangesRequested))

/** The back-up targets: the open, then the usable attempts on the current line, oldest first. */
export const modelTargets = (model: Model): ReadonlyArray<BackUpTarget> => [
  toOpen,
  ...Arr.map(
    Arr.filter(modelCurrent(model), (n) =>
      Option.exists(attemptN(model, n), isUsable),
    ),
    toAttempt,
  ),
]

/** The state's kind and the attempt awaited, as the model sees them. */
export const modelState = (
  model: Model,
): { readonly kind: ModelKind; readonly awaited: Option.Option<number> } =>
  Option.isSome(pending(model))
    ? { kind: "Interrupted", awaited: Option.none() }
    : model.rejected
      ? { kind: "Rejected", awaited: Option.none() }
      : Option.isNone(model.position)
        ? { kind: "OpenNoAttempt", awaited: Option.none() }
        : { kind: "AwaitingHandoff", awaited: model.position }

/** Appends `events` to the model's log. */
const logged = (model: Model, events: ReadonlyArray<ProjectEvent>): Model => ({
  ...model,
  events: Arr.appendAll(model.events, events),
})

/** The latest `SnapshotKept` in `events` whose point `isPoint` accepts. */
const lastKept = (
  events: ReadonlyArray<ProjectEvent>,
  isPoint: (point: KeptPoint) => boolean,
) =>
  Arr.findLast(Arr.filter(events, Schema.is(SnapshotKept)), (kept) =>
    isPoint(kept.point),
  )

/**
 * The `SnapshotKept(KeptAtStart)` of attempt `id` in `events`, read from
 * the log as the test's own lookup, apart from Program's.
 */
export const keptStartIn = (
  events: ReadonlyArray<ProjectEvent>,
  id: OpId,
): Option.Option<SnapshotKept> =>
  lastKept(
    events,
    (point) => Schema.is(KeptAtStart)(point) && point.opId === id,
  )

/** The `SnapshotKept(KeptAtEnd)` of attempt `id` in `events`, read from the log as {@link keptStartIn} is. */
export const keptEndIn = (
  events: ReadonlyArray<ProjectEvent>,
  id: OpId,
): Option.Option<SnapshotKept> =>
  lastKept(events, (point) => Schema.is(KeptAtEnd)(point) && point.opId === id)

/**
 * The kept tree a back-up to `target` restores, read from the model's log
 * (dogfood-8c owner ruling 5): the open tree, a review's start (the tree
 * it was given), or another attempt's end tree.
 */
export const keptForTarget = (
  model: Model,
  target: BackUpTarget,
): Option.Option<SnapshotKept> =>
  Schema.is(BackUpToOpen)(target)
    ? lastKept(model.events, Schema.is(KeptAtOpen))
    : Option.exists(
          attemptWith(model, target.opId),
          (a) => a.role === Roles.Reviewer,
        )
      ? keptStartIn(model.events, target.opId)
      : keptEndIn(model.events, target.opId)

/** How a launched attempt ends, an outcome or none for the owner's end, and its weight. */
interface Ending {
  readonly outcome: Option.Option<StepOutcome>
  readonly weight: number
}

/**
 * Launches attempt n in `role` from the position, on the work tree's tree:
 * its parent is the position, a correction is counted at once, and a
 * review hands the model the work tree's tree as the reviewed one. Its
 * `Intended` records the round from the model's own count of corrections
 * before it, and a review is admitted only with a waiver, so its batches Q
 * and W come first and its `Intended` names the waiver (owner finding F2;
 * {@link admittedLaunch}). Batch I ends with its start kept on the work
 * tree's tree. Then it finishes, batch F ending with its end kept on the
 * tree it leaves (a review, read-only, leaves the tree it was handed;
 * owner finding F3), moving the position to it and that tree into the work
 * tree, or is ended by the owner.
 */
const launch = (model: Model, role: Role, ending: Ending): Model => {
  const n = Arr.length(model.attempts) + 1
  const start = model.worktree
  const reviewed = role === Roles.Reviewer ? Option.some(start) : model.reviewed
  const startEvents = admittedLaunch(
    n,
    role,
    model.position,
    Arr.length(model.counted),
    start,
  )
  const end = attemptEndTree(n, role, start)
  const started: Model = {
    ...model,
    attempts: Arr.append(model.attempts, {
      n,
      role,
      parent: model.position,
      outcome: Option.none(),
      withdrawn: false,
      reviewedBefore: model.reviewed,
      reviewedAt: Option.none(),
    }),
    counted:
      role === Roles.Corrector ? Arr.append(model.counted, n) : model.counted,
    reviewed,
  }
  return Option.match(ending.outcome, {
    onNone: () =>
      logged(started, Arr.appendAll(startEvents, endedByTheOwner(n))),
    onSome: (outcome) => ({
      ...logged(started, [
        ...startEvents,
        ...ended(n, role, outcome),
        keptAtEnd(n, end),
      ]),
      attempts: changed(started, n, (a) => ({
        ...a,
        outcome: Option.some(outcome),
        reviewedAt: reviewed,
      })),
      position: Option.some(n),
      worktree: end,
    }),
  })
}

/** How a restore's request ends: complete, incomplete, unverified, or with no result (a crash). */
type RestoreEnding = "complete" | "incomplete" | "unverified" | "crash"

/** The endings of a first request; a rerun always appends a result. */
const firstEndings: ReadonlyArray<RestoreEnding> = [
  "complete",
  "incomplete",
  "unverified",
  "crash",
]
const rerunEndings: ReadonlyArray<RestoreEnding> = [
  "complete",
  "incomplete",
  "unverified",
]

/** The weight of a restore's ending. */
const restoreWeight = (ending: RestoreEnding): number =>
  ending === "complete" ? Weights.restored : Weights.heldResult

/** The held request with `last` as its last result. */
const heldWith = (model: Model, last: HeldResult): Model => ({
  ...model,
  held: Option.map(model.held, (held) => ({
    ...held,
    last: Option.some(last),
  })),
})

/** The model with `request` appended and held, unless a request is held already (a rerun). */
const requested = (
  model: Model,
  request: RetryRequested | BackUpRequested,
): Model =>
  Option.isSome(model.held)
    ? model
    : {
        ...logged(model, [request]),
        held: Option.some({ request, last: Option.none() }),
      }

/** The owner's note on a retry. */
const retryNote = "Run it again."

/** The owner's note on a back-up. */
const backUpNote = "Back up."

/** The retry request of attempt `a`, carrying its kept start tree; none when its start was not kept. */
const retryRequestOf = (
  model: Model,
  a: ModelAttempt,
): Option.Option<RetryRequested> =>
  Option.map(
    keptStartIn(model.events, opId(a.n)),
    (kept) =>
      new RetryRequested({
        sessionId,
        endedOpId: opId(a.n),
        tree: kept.tree,
        excludeDigest: kept.excludeDigest,
        note: retryNote,
      }),
  )

/**
 * The retry of attempt `n` by `request`: the request unless one is held,
 * then its result; a completed one puts the attempt's kept start tree back
 * in the work tree.
 */
const retry = (
  model: Model,
  request: RetryRequested,
  n: number,
  ending: RestoreEnding,
): Model => {
  const asked = requested(model, request)
  return ending === "complete"
    ? {
        ...withdrawn(logged(asked, [stepRetried(n)]), n),
        worktree: request.tree,
      }
    : ending === "incomplete"
      ? heldWith(logged(asked, [retryIncomplete(n)]), retryIncomplete(n))
      : ending === "unverified"
        ? heldWith(logged(asked, [retryUnverified(n)]), retryUnverified(n))
        : asked
}

/** `StepRetried`: n is withdrawn, uncounted, and the line returns to where it started. */
const withdrawn = (model: Model, n: number): Model =>
  Option.match(attemptN(model, n), {
    onNone: () => model,
    onSome: (a) => ({
      ...model,
      attempts: changed(model, n, (it) => ({ ...it, withdrawn: true })),
      position: a.parent,
      counted: Arr.filter(model.counted, (c) => c !== n),
      reviewed: a.reviewedBefore,
      held: Option.none(),
    }),
  })

/** The back-up request to `target`, carrying its kept tree; none when that tree was not kept. */
const backUpRequestOf = (
  model: Model,
  target: BackUpTarget,
  keepCount: boolean,
): Option.Option<BackUpRequested> =>
  Option.map(
    keptForTarget(model, target),
    (kept) =>
      new BackUpRequested({
        sessionId,
        target,
        tree: kept.tree,
        excludeDigest: kept.excludeDigest,
        keepCount,
        note: backUpNote,
      }),
  )

/**
 * The back-up by `request`: the request unless one is held, then its
 * result; a completed one puts the target's kept tree back in the work tree.
 */
const backUpTo = (
  model: Model,
  request: BackUpRequested,
  ending: RestoreEnding,
): Model => {
  const asked = requested(model, request)
  return ending === "complete"
    ? {
        ...movedTo(
          logged(asked, [backedUp(request.target)]),
          request.target,
          request.keepCount,
        ),
        worktree: request.tree,
      }
    : ending === "incomplete"
      ? heldWith(
          logged(asked, [backUpIncomplete(request.target)]),
          backUpIncomplete(request.target),
        )
      : ending === "unverified"
        ? heldWith(
            logged(asked, [backUpUnverified(request.target)]),
            backUpUnverified(request.target),
          )
        : asked
}

/** The model's point a back-up target names. */
const pointOf = (model: Model, target: BackUpTarget): Option.Option<number> =>
  Schema.is(BackUpToOpen)(target)
    ? Option.none()
    : Option.map(attemptWith(model, target.opId), (a) => a.n)

/** The attempts on the current line after `target`, which a back-up to it supersedes. */
const supersededBy = (
  model: Model,
  target: BackUpTarget,
): ReadonlyArray<number> => {
  const stays = chainOf(model, pointOf(model, target))
  return Arr.filter(modelCurrent(model), (n) => !Arr.contains(stays, n))
}

/** Whether a back-up to `target` supersedes a correction. */
const supersedesCorrection = (model: Model, target: BackUpTarget): boolean =>
  Arr.some(supersededBy(model, target), (n) =>
    Option.exists(attemptN(model, n), isCorrection),
  )

/**
 * `BackedUp`: the attempts on the current line after the target are
 * superseded now; without `keepCount` their corrections leave the count.
 * The position moves to the target, the rejection clears, and the
 * reviewed tree is the one the model had when the target finished.
 */
const movedTo = (
  model: Model,
  target: BackUpTarget,
  keepCount: boolean,
): Model => {
  const point = pointOf(model, target)
  const superseded = supersededBy(model, target)
  return {
    ...model,
    position: point,
    rejected: false,
    counted: keepCount
      ? model.counted
      : Arr.filter(model.counted, (c) => !Arr.contains(superseded, c)),
    reviewed: Option.flatMap(point, (n) =>
      Option.flatMap(attemptN(model, n), (a) => a.reviewedAt),
    ),
    held: Option.none(),
  }
}

/** The endings a launch of `role` may have, with their weights. */
const endings = (role: Role): ReadonlyArray<Ending> =>
  role === Roles.Reviewer
    ? [
        { outcome: Option.some(new Success()), weight: Weights.reviewClean },
        {
          outcome: Option.some(new ChangesRequested()),
          weight: Weights.changesAsked,
        },
        { outcome: Option.some(new Unclassified()), weight: Weights.unusable },
        { outcome: Option.none(), weight: Weights.endedByOwner },
      ]
    : [
        { outcome: Option.some(new Success()), weight: Weights.success },
        {
          outcome: Option.some(new Crashed({ signal: "SIGKILL" })),
          weight: Weights.unusable,
        },
        { outcome: Option.none(), weight: Weights.endedByOwner },
      ]

/** The name of an ending in a failure message: its outcome as JSON, or the owner's end. */
const endingName = (ending: Ending): string =>
  Option.match(ending.outcome, {
    onNone: () => "ended by the owner",
    onSome: (outcome) => Formatter.formatJson(outcome),
  })

/** What a launch of `role` ending with `ending` covers. */
const launchCovers = (role: Role, ending: Ending): ReadonlyArray<Covered> =>
  role === Roles.Corrector
    ? [Coverage.Correction]
    : Option.exists(ending.outcome, Schema.is(ChangesRequested))
      ? [Coverage.ChangesRequested]
      : []

/** One launch action per ending. */
const launches = (role: Role): ReadonlyArray<ModelAction> =>
  Arr.map(endings(role), (ending) => ({
    name: `${role}: ${endingName(ending)}`,
    covers: launchCovers(role, ending),
    weight: ending.weight,
    retried: Option.none(),
    backedUp: Option.none(),
    apply: (model: Model) => launch(model, role, ending),
  }))

/** What a retry of `a` ending with `ending` covers, besides its rerun. */
const retryCovers = (
  a: ModelAttempt,
  ending: RestoreEnding,
): ReadonlyArray<Covered> =>
  ending !== "complete"
    ? []
    : isCorrection(a)
      ? [Coverage.RetryCompleted, Coverage.CorrectionRetried]
      : [Coverage.RetryCompleted]

/** What a back-up by `request` ending with `ending` covers in `model`, besides its rerun. */
const backUpCovers = (
  model: Model,
  request: BackUpRequested,
  ending: RestoreEnding,
): ReadonlyArray<Covered> =>
  ending === "complete" && supersedesCorrection(model, request.target)
    ? [
        request.keepCount
          ? Coverage.BackUpKeptCorrection
          : Coverage.BackUpRefundedCorrection,
      ]
    : []

/** The retry of `a` by `request` ending with `ending`, first or `rerun`. */
const retryAction = (
  a: ModelAttempt,
  request: RetryRequested,
  ending: RestoreEnding,
  rerun: boolean,
): ModelAction => ({
  name: `${rerun ? "retry again" : "retry"} of ${opId(a.n)}: ${ending}`,
  covers: rerun
    ? [Coverage.RetryRerun, ...retryCovers(a, ending)]
    : retryCovers(a, ending),
  weight: restoreWeight(ending),
  retried: Option.some(a.n),
  backedUp: Option.none(),
  apply: (m: Model) => retry(m, request, a.n, ending),
})

/** The name of a back-up action. */
const backUpName = (
  request: BackUpRequested,
  ending: RestoreEnding,
  rerun: boolean,
) => {
  const target = Schema.is(BackUpToOpen)(request.target)
    ? "open"
    : request.target.opId
  return `${rerun ? "back-up again" : "back-up"} to ${target}${request.keepCount ? " keeping" : ""}: ${ending}`
}

/** The back-up by `request` ending with `ending` in `model`, first or `rerun`. */
const backUpAction = (
  model: Model,
  request: BackUpRequested,
  ending: RestoreEnding,
  rerun: boolean,
): ModelAction => ({
  name: backUpName(request, ending, rerun),
  covers: rerun
    ? [Coverage.BackUpRerun, ...backUpCovers(model, request, ending)]
    : backUpCovers(model, request, ending),
  weight: restoreWeight(ending),
  retried: Option.none(),
  backedUp: Option.some(request),
  apply: (m: Model) => backUpTo(m, request, ending),
})

/** The rerun of a held retry, which names the same request, with each ending. */
const retryReruns = (
  model: Model,
  request: RetryRequested,
): ReadonlyArray<ModelAction> =>
  Option.match(attemptWith(model, request.endedOpId), {
    onNone: () => [],
    onSome: (a) =>
      Arr.map(rerunEndings, (ending) => retryAction(a, request, ending, true)),
  })

/** The rerun of a held back-up, which names the same target and keep-count, with each ending. */
const backUpReruns = (
  model: Model,
  request: BackUpRequested,
): ReadonlyArray<ModelAction> =>
  Arr.map(rerunEndings, (ending) => backUpAction(model, request, ending, true))

/** The rerun of the held `request`. */
const rerunsOf = (
  model: Model,
  request: RetryRequested | BackUpRequested,
): ReadonlyArray<ModelAction> =>
  Schema.is(RetryRequested)(request)
    ? retryReruns(model, request)
    : backUpReruns(model, request)

/** The first retry of the pending attempt `a`, with each ending; none when its start was not kept. */
const retries = (model: Model, a: ModelAttempt): ReadonlyArray<ModelAction> =>
  Option.match(retryRequestOf(model, a), {
    onNone: () => [],
    onSome: (request) =>
      Arr.map(firstEndings, (ending) => retryAction(a, request, ending, false)),
  })

/** A group of `actions` with `weight`. */
const group = (
  weight: number,
  actions: ReadonlyArray<ModelAction>,
): ActionGroup => ({ weight, actions })

/** The groups of the state's actions, before the empty ones are left out. */
const groupsNow = (model: Model): ReadonlyArray<ActionGroup> =>
  Option.match(model.held, {
    onSome: (held) => [
      group(Weights.restoreGroup, rerunsOf(model, held.request)),
    ],
    onNone: () =>
      Option.match(pending(model), {
        onSome: (a) => [group(Weights.restoreGroup, retries(model, a))],
        onNone: () => [
          group(Weights.launchGroup, launchesNow(model)),
          group(Weights.rejectGroup, rejectionsNow(model)),
          group(Weights.grantGroup, [grantAction]),
          group(
            Weights.backUpGroup,
            Arr.flatMap(modelTargets(model), (target) =>
              backUpsTo(model, target),
            ),
          ),
        ],
      }),
  })

/**
 * The actions tarlatan's rules allow in the model's state (dogfood-8b
 * task, "Tests"), in weighted groups: the test picks a group, then an
 * action of it, each by its weight. Empty groups are left out. While a
 * restore is held, only its rerun, which names the same request and
 * appends only a result. In `Interrupted`, a retry. Otherwise: the launch
 * the awaited handoff allows (a correction only below the limit);
 * `reject` of a usable attempt; `rounds grant`; and a back-up to each
 * target with and without keep-count.
 */
export const actionGroupsOf = (model: Model): ReadonlyArray<ActionGroup> =>
  Arr.filter(groupsNow(model), (it) => Arr.isReadonlyArrayNonEmpty(it.actions))

/** The attempt awaiting its handoff, none when the state is rejected or at the open. */
const awaitedAttempt = (model: Model): Option.Option<ModelAttempt> =>
  model.rejected
    ? Option.none()
    : Option.flatMap(model.position, (n) => attemptN(model, n))

/**
 * The launches the state allows: an implementation from the open, a review
 * after a usable change, a correction after a review asking for changes
 * below the limit; none while rejected.
 */
const launchesNow = (model: Model): ReadonlyArray<ModelAction> =>
  model.rejected
    ? []
    : Option.match(awaitedAttempt(model), {
        onNone: () => launches(Roles.Implementer),
        onSome: (a) => launchesAfter(model, a),
      })

/** The launches after the awaited attempt `a`. */
const launchesAfter = (
  model: Model,
  a: ModelAttempt,
): ReadonlyArray<ModelAction> =>
  !isUsable(a)
    ? []
    : a.role !== Roles.Reviewer
      ? launches(Roles.Reviewer)
      : askedForChanges(a) && belowLimit(model)
        ? launches(Roles.Corrector)
        : []

/** `reject` of the awaited attempt when it is usable. */
const rejectionsNow = (model: Model): ReadonlyArray<ModelAction> =>
  Option.exists(awaitedAttempt(model), isUsable) ? [rejectAction] : []

/** Whether a correction may still run: the corrections counted are below the limit. */
const belowLimit = (model: Model): boolean =>
  Arr.length(model.counted) < maxCorrections + model.grants

/** `reject` of the attempt awaiting its handoff. */
const rejectAction: ModelAction = {
  name: "reject",
  covers: [Coverage.Rejection],
  weight: 1,
  retried: Option.none(),
  backedUp: Option.none(),
  apply: (model) =>
    Option.match(model.position, {
      onNone: () => model,
      onSome: (n) => ({ ...logged(model, [rejected(n)]), rejected: true }),
    }),
}

/** The first back-ups by `request`, with each ending. */
const firstBackUps = (
  model: Model,
  request: BackUpRequested,
): ReadonlyArray<ModelAction> =>
  Arr.map(firstEndings, (ending) => backUpAction(model, request, ending, false))

/** A back-up to `target` with and without keep-count, with each ending; none when its tree was not kept. */
const backUpsTo = (
  model: Model,
  target: BackUpTarget,
): ReadonlyArray<ModelAction> =>
  Arr.flatMap([false, true], (keepCount) =>
    Option.getOrElse(
      Option.map(backUpRequestOf(model, target, keepCount), (request) =>
        firstBackUps(model, request),
      ),
      () => [],
    ),
  )

/** `rounds grant 1`. */
const grantAction: ModelAction = {
  name: "rounds grant",
  covers: [],
  weight: 1,
  retried: Option.none(),
  backedUp: Option.none(),
  apply: (m) => ({
    ...logged(m, [
      new RoundsGranted({ sessionId, count: 1, note: "One more." }),
    ]),
    grants: m.grants + 1,
  }),
}

/** The `StepRetried` the model's log ends with, if its last action withdrew an attempt. */
export const justRetried = (model: Model): Option.Option<StepRetried> =>
  Option.filter(Arr.last(model.events), Schema.is(StepRetried))
