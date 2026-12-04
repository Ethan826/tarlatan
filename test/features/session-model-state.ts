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
import { type Role } from "../../src/domain/roles.ts"
import { Option, Array as Arr } from "effect"
import { type StepOutcome } from "../../src/domain/outcomes.ts"
import type { Revision, OpId } from "../../src/domain/ids.ts"
import { BackUpRequested } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import type { HeldRestore } from "../../src/domain/session-state.ts"
import { openBatch } from "./line-kept-trees.ts"
import { openTree } from "./line-requests.ts"
import { opId } from "./session-fixtures.ts"

/** One attempt in the model. */
export interface ModelAttempt {
  readonly n: number
  readonly role: Role
  /** The attempt awaiting handoff when this one launched; none for the open. */
  readonly parent: Option.Option<number>
  /**
   * Its outcome once it finished; none while it runs or after the owner ended
   * it.
   */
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
export const attemptN = (
  model: Model,
  n: number,
): Option.Option<ModelAttempt> =>
  Arr.findFirst(model.attempts, (a) => a.n === n)

/** The model's attempt whose opId is `id`. */
export const attemptWith = (
  model: Model,
  id: OpId,
): Option.Option<ModelAttempt> =>
  Arr.findFirst(model.attempts, (a) => opId(a.n) === id)

/** Replaces attempt n with `change` applied. */
export const changed = (
  model: Model,
  n: number,
  change: (a: ModelAttempt) => ModelAttempt,
): ReadonlyArray<ModelAttempt> =>
  Arr.map(model.attempts, (a) => (a.n === n ? change(a) : a))

/** Whether the attempt finished. */
export const isDone = (a: ModelAttempt): boolean => Option.isSome(a.outcome)

/**
 * Whether the attempt runs or was ended by the owner, and was not withdrawn.
 */
export const isPending = (a: ModelAttempt): boolean =>
  Option.isNone(a.outcome) && !a.withdrawn
