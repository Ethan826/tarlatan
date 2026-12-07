// The model of C9's property (dogfood-25 owner ruling 4, the task's "C9's
// property test" row): a session's attempts with their parents, the line's
// position and the current tree, kept here apart from Features, and the
// steps that append what the commands append. It answers which tree a
// back-up to a target restores: the start of the line's last attempt when
// the target is that attempt's parent on the current line and its start
// was kept, else the target's own tree (the open's, a review's start,
// another attempt's end), and none when that tree was not kept either.
import { Array as Arr, Option, Schema } from "effect"
import { type BackUpRequested, BackUpToOpen } from "../../src/domain/events.ts"
import type { BackUpTarget } from "../../src/domain/session-commands.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import {
  keptAtOpen,
  openTree,
  toAttempt,
  toOpen,
} from "../features/line-requests.ts"
import { opened, opId } from "../features/session-fixtures.ts"

/**
 * One attempt as the model keeps it: `own` is the tree it left (an
 * editing attempt's end, a review's handed tree) and `ownKept` whether its
 * `SnapshotKept(KeptAtEnd)` was logged.
 */
export interface RunAttempt {
  readonly n: number
  readonly role: Role
  readonly parent: Option.Option<number>
  readonly usable: boolean
  readonly start: Option.Option<Revision>
  readonly own: Revision
  readonly ownKept: boolean
}

/** The model after some steps. */
export interface RunModel {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly attempts: ReadonlyArray<RunAttempt>
  readonly position: Option.Option<number>
  readonly current: Revision
  readonly changes: number
  readonly held: Option.Option<BackUpRequested>
}

/** A session just opened on `openTree`, its open kept. */
export const runStart: RunModel = {
  events: [opened(), keptAtOpen],
  attempts: [],
  position: Option.none(),
  current: openTree,
  changes: 0,
  held: Option.none(),
}

/** The attempt `n`. */
export const attemptAt = (model: RunModel, n: number) =>
  Arr.findFirst(model.attempts, (attempt) => attempt.n === n)

/** The attempt at the line's position, if any. */
export const atPosition = (model: RunModel) =>
  Option.flatMap(model.position, (n) => attemptAt(model, n))

/** The chain of attempts from the position back to the open. */
export const currentChain = (model: RunModel): ReadonlyArray<number> => {
  const chain: Array<number> = []
  let point = model.position
  while (Option.isSome(point)) {
    chain.unshift(point.value)
    point = Option.flatMap(attemptAt(model, point.value), (a) => a.parent)
  }
  return chain
}

/** The open, then every usable attempt on the current line. */
export const runTargets = (model: RunModel): ReadonlyArray<BackUpTarget> => [
  toOpen,
  ...Arr.map(
    Arr.filter(currentChain(model), (n) =>
      Option.exists(attemptAt(model, n), (attempt) => attempt.usable),
    ),
    toAttempt,
  ),
]

/** The point a target names: none for the open. */
export const pointOf = (
  model: RunModel,
  target: BackUpTarget,
): Option.Option<number> =>
  Schema.is(BackUpToOpen)(target)
    ? Option.none()
    : Option.map(
        Arr.findFirst(model.attempts, (a) => opId(a.n) === target.opId),
        (attempt) => attempt.n,
      )

/** Whether two points are the same: both the open, or one attempt. */
const samePoint = (one: Option.Option<number>, other: Option.Option<number>) =>
  Option.match(one, {
    onNone: () => Option.isNone(other),
    onSome: (n) => Option.contains(other, n),
  })

/** The line's last attempt when it is on the current line. */
export const lastOnLine = (model: RunModel) =>
  Option.filter(Arr.last(model.attempts), (last) =>
    Arr.contains(currentChain(model), last.n),
  )

/** Whether `target` is the parent of the last attempt on the line. */
export const isLastParent = (model: RunModel, target: BackUpTarget) =>
  Option.exists(lastOnLine(model), (last) =>
    samePoint(last.parent, pointOf(model, target)),
  )

/**
 * The target's own tree, when it was kept: the open's, a review's start,
 * another attempt's end.
 */
export const ownTree = (model: RunModel, target: BackUpTarget) =>
  Option.match(pointOf(model, target), {
    onNone: () => Option.some(openTree),
    onSome: (n) =>
      Option.flatMap(attemptAt(model, n), (attempt) =>
        attempt.role === Roles.Reviewer
          ? attempt.start
          : attempt.ownKept
            ? Option.some(attempt.own)
            : Option.none(),
      ),
  })

/** The tree a back-up to `target` restores, by the model. */
export const restoredBy = (
  model: RunModel,
  target: BackUpTarget,
): Option.Option<Revision> =>
  Option.orElse(
    Option.flatMap(
      Option.filter(lastOnLine(model), () => isLastParent(model, target)),
      (last) => last.start,
    ),
    () => ownTree(model, target),
  )
