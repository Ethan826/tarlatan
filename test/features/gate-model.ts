// A model of review lines for the standing gate's property (dogfood-23
// owner ruling 2), apart from src/features: it keeps its own position,
// parents and outcomes, appends the events the commands append, and its
// reference names the standing gate in its own words: a gate review (Codex,
// whole) on the current line that passes, with no usable correction anywhere
// after it on the line, the latest such.
import { Array as Arr, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import {
  ChangesRequested,
  Crashed,
  RateLimited,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { keptOnTreeA } from "./command-fixtures.ts"
import { type ReviewBy, reviewBatchI, reviewEnd } from "./gate-fixtures.ts"
import { backUp, retried, toAttempt, toOpen } from "./line-requests.ts"
import { overruled } from "./rulings-fixtures.ts"
import {
  approved,
  endedByOwner,
  finished,
  intended,
  launched,
  opId,
  treeA,
} from "./session-fixtures.ts"

/** One attempt as the model keeps it. */
export interface GateAttempt {
  readonly n: number
  readonly role: Role
  readonly by: Option.Option<ReviewBy>
  readonly parent: Option.Option<number>
  readonly outcome: Option.Option<StepOutcome>
  readonly findings: Option.Option<ReadonlyArray<string>>
  readonly overruled: ReadonlyArray<string>
  readonly withdrawn: boolean
}

/** The model after some steps. */
export interface GateModel {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly attempts: ReadonlyArray<GateAttempt>
  readonly position: Option.Option<number>
  readonly rulings: number
}

/** What a review ends with: its outcome and its findings record. */
export interface ReviewEnding {
  readonly outcome: Option.Option<StepOutcome>
  readonly findings: Option.Option<ReadonlyArray<string>>
}

/** The endings a generated review takes; none is the owner's end. */
export const reviewEndings: ReadonlyArray<ReviewEnding> = [
  { outcome: Option.some(new Success()), findings: Option.some([]) },
  {
    outcome: Option.some(new ChangesRequested()),
    findings: Option.some(["F1"]),
  },
  {
    outcome: Option.some(new ChangesRequested()),
    findings: Option.some(["F1", "F2"]),
  },
  { outcome: Option.some(new ChangesRequested()), findings: Option.none() },
  {
    outcome: Option.some(new Crashed({ signal: "SIGKILL" })),
    findings: Option.none(),
  },
  {
    outcome: Option.some(new RateLimited({ windows: [] })),
    findings: Option.none(),
  },
  { outcome: Option.some(new Unclassified()), findings: Option.none() },
  { outcome: Option.none(), findings: Option.none() },
]

/** The model's attempt n. */
export const attemptOf = (model: GateModel, n: number) =>
  Arr.findFirst(model.attempts, (a) => a.n === n)

/** The current line, oldest first: the parents from the position. */
export const lineOf = (model: GateModel): ReadonlyArray<GateAttempt> =>
  Arr.reverse(
    Arr.unfold(model.position, (at) =>
      Option.map(
        Option.flatMap(at, (n) => attemptOf(model, n)),
        (a): readonly [GateAttempt, Option.Option<number>] => [a, a.parent],
      ),
    ),
  )

const isSuccess = Schema.is(Success)
const isChanges = Schema.is(ChangesRequested)

/** Whether an outcome lets the session go on after `role`. */
const usableAs = (role: Role, outcome: StepOutcome) =>
  isSuccess(outcome) || (role === Roles.Reviewer && isChanges(outcome))

/** Whether the attempt finished usable. */
export const finishedUsable = (a: GateAttempt) =>
  Option.exists(a.outcome, (outcome) => usableAs(a.role, outcome))

/** Whether every finding the review recorded, at least one, is overruled. */
const allOverruled = (a: GateAttempt) =>
  Option.exists(
    a.findings,
    (ids) => ids.length > 0 && ids.every((id) => a.overruled.includes(id)),
  )

/** Whether a review passes, by the model's own record. */
export const passes = (a: GateAttempt) =>
  Option.exists(
    a.outcome,
    (outcome) => isSuccess(outcome) || (isChanges(outcome) && allOverruled(a)),
  )

/** Whether a review is Codex's on the whole tree. */
const isGate = (a: GateAttempt) =>
  a.role === Roles.Reviewer &&
  Option.exists(
    a.by,
    (by) => by.client === Clients.Codex && by.scope === ReviewScopes.Whole,
  )

/** The reference standing gate: see the module comment. */
export const referenceGate = (model: GateModel): Option.Option<number> => {
  const line = lineOf(model)
  const unseated = (index: number) =>
    line
      .slice(index + 1)
      .some((later) => later.role === Roles.Corrector && finishedUsable(later))
  const standing = line.filter(
    (a, index) => isGate(a) && passes(a) && !unseated(index),
  )
  return Option.map(Arr.last(standing), (a) => a.n)
}

/** `model` with `events` appended. */
const logged = (model: GateModel, events: ReadonlyArray<ProjectEvent>) => ({
  ...model,
  events: [...model.events, ...events],
})

/** A new attempt from the position, and the position on it once finished. */
const launchedAttempt = (
  model: GateModel,
  a: GateAttempt,
  events: ReadonlyArray<ProjectEvent>,
): GateModel => ({
  ...logged(model, events),
  attempts: [...model.attempts, a],
  position: Option.isSome(a.outcome) ? Option.some(a.n) : model.position,
})

/** An attempt record from the position. */
const attemptRecord = (
  model: GateModel,
  role: Role,
  outcome: Option.Option<StepOutcome>,
): GateAttempt => ({
  n: model.attempts.length + 1,
  role,
  by: Option.none(),
  parent: model.position,
  outcome,
  findings: Option.none(),
  overruled: [],
  withdrawn: false,
})

/** An implementation or a correction that finished with `outcome`. */
export const edited = (
  model: GateModel,
  role: Role,
  outcome: StepOutcome,
): GateModel => {
  const a = attemptRecord(model, role, Option.some(outcome))
  const handoff = Option.match(model.position, {
    onNone: () => [],
    onSome: (m) => [approved(m, Roles.Corrector)],
  })
  return launchedAttempt(model, a, [
    ...handoff,
    intended(a.n, role),
    launched(a.n),
    finished(a.n, outcome),
    ...(usableAs(role, outcome)
      ? [keptOnTreeA(new KeptAtEnd({ opId: opId(a.n) }))]
      : []),
  ])
}

/** A review by `by` from the position, ending as `ending`. */
export const reviewedBy = (
  model: GateModel,
  by: ReviewBy,
  ending: ReviewEnding,
): GateModel => {
  const a = {
    ...attemptRecord(model, Roles.Reviewer, ending.outcome),
    by: Option.some(by),
    findings: ending.findings,
  }
  const from = Option.getOrElse(model.position, () => 0)
  const end = Option.match(ending.outcome, {
    onNone: () => [launched(a.n), endedByOwner(a.n)],
    onSome: (outcome) => reviewEnd(a.n, outcome, ending.findings),
  })
  return launchedAttempt(model, a, [
    ...reviewBatchI(a.n, from, by, treeA, treeA),
    ...end,
  ])
}

/** The owner overrules finding `id` of the review at the position. */
export const overruledAt = (model: GateModel, n: number, id: string) => ({
  ...logged(model, overruled(n, id, model.rulings + 1)),
  rulings: model.rulings + 1,
  attempts: model.attempts.map((a) =>
    a.n === n ? { ...a, overruled: [...a.overruled, id] } : a,
  ),
})

/** A back-up to attempt `target`, or to the open when none. */
export const backedUpTo = (
  model: GateModel,
  target: Option.Option<number>,
): GateModel => ({
  ...logged(
    model,
    backUp(Option.match(target, { onNone: () => toOpen, onSome: toAttempt })),
  ),
  position: target,
})

/** A retry withdrawing the owner-ended attempt n. */
export const retriedAttempt = (model: GateModel, n: number): GateModel => ({
  ...logged(model, retried(n)),
  attempts: model.attempts.map((a) =>
    a.n === n ? { ...a, withdrawn: true } : a,
  ),
})
