// Hand-built completions of the current-tree model (dogfood-22 owner ruling
// 4, F3): a `StepRetried` or a `BackedUp` the line accepts with no request
// held, or with a request held for another attempt or target, and, while a
// restore is held, a completion of the other command (correction finding
// 12). tarlatan's commands never append these; the logs are built by hand
// so the fold's rule is checked on them: the current tree becomes unknown,
// never a guess, and a completion the line does not accept moves nothing.
import { Array as Arr, Option, Schema } from "effect"
import {
  type BackUpTarget,
  BackUpRequested,
  BackUpToOpen,
  RetryRequested,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { backedUp, stepRetried, toAttempt } from "./line-requests.ts"
import { strayTree } from "./line-changes.ts"
import { hash, opId, sessionId } from "./session-fixtures.ts"
import { logged, modelTargets, pending } from "./session-model-launch.ts"
import { movedTo } from "./session-model-back-up.ts"
import { withdrawn } from "./session-model-retry.ts"
import {
  type TreeAction,
  type TreeCovered,
  type TreeModel,
  TreeCoverage,
} from "./session-model-tree.ts"

/** An attempt no model launches, which a stray request names. */
const strayAttempt = 999

/** A retry request for the attempt no model launches. */
const strayRetry = new RetryRequested({
  sessionId,
  endedOpId: opId(strayAttempt),
  tree: strayTree,
  excludeDigest: hash,
  note: "Run another.",
})

/** A back-up request to the attempt no model launches. */
const strayBackUp = new BackUpRequested({
  sessionId,
  target: toAttempt(strayAttempt),
  tree: strayTree,
  excludeDigest: hash,
  keepCount: false,
  note: "Back up elsewhere.",
})

/**
 * The hand-built completions the model's state allows, with no restore
 * held: in `Interrupted`, a `StepRetried` of the pending attempt with no
 * request or after a request for another attempt; elsewhere, a `BackedUp`
 * to each target with no request or after a request to another target.
 */
export const mismatchesNow = (model: TreeModel): ReadonlyArray<TreeAction> =>
  Option.isSome(model.base.held)
    ? crossMismatches(model)
    : Option.match(pending(model.base), {
        onSome: (a) => [
          retryMismatch(a.n, [], TreeCoverage.RetryUnrequested),
          retryMismatch(a.n, [strayRetry], TreeCoverage.RetryOtherRequest),
          acceptedRetryWhileBackUpHeld(a.n),
        ],
        onNone: () =>
          Arr.flatMap(modelTargets(model.base), (target) => [
            backUpMismatch(target, [], TreeCoverage.BackUpUnrequested),
            backUpMismatch(
              target,
              [strayBackUp],
              TreeCoverage.BackUpOtherRequest,
            ),
          ]),
      })

/**
 * `before`, then a `StepRetried` of pending attempt n: the line withdraws
 * n, and the tree is unknown.
 */
const retryMismatch = (
  n: number,
  before: ReadonlyArray<ProjectEvent>,
  covers: TreeCovered,
): TreeAction => ({
  name: `hand-built StepRetried of ${opId(n)}: ${covers}`,
  covers: [covers],
  weight: 1,
  apply: (model) => ({
    ...model,
    base: withdrawn(logged(model.base, [...before, stepRetried(n)]), n),
    expected: Option.none(),
  }),
})

/**
 * `before`, then a `BackedUp` to `target`: the line moves there and the
 * rejection clears, nothing is restored, and the tree is unknown.
 */
const backUpMismatch = (
  target: BackUpTarget,
  before: ReadonlyArray<ProjectEvent>,
  covers: TreeCovered,
): TreeAction => ({
  name: `hand-built BackedUp to ${targetName(target)}: ${covers}`,
  covers: [covers],
  weight: 1,
  apply: (model) => ({
    ...model,
    base: movedTo(
      logged(model.base, [...before, backedUp(target)]),
      target,
      false,
    ),
    expected: Option.none(),
  }),
})

/**
 * The hand-built completions of the other command while a restore is held
 * (correction finding 12): with a retry held, a `BackedUp` to the open, which
 * the line accepts, so the tree is unknown and the retry stays held; with a
 * back-up held, a `StepRetried` of an attempt the line does not know, which
 * it does not accept, so the tree is as it was and the back-up stays held.
 */
const crossMismatches = (model: TreeModel): ReadonlyArray<TreeAction> =>
  Option.match(model.base.held, {
    onNone: () => [],
    onSome: (held) =>
      Schema.is(RetryRequested)(held.request)
        ? [backUpWhileRetryHeld]
        : [retryWhileBackUpHeld],
  })

/**
 * A `BackedUp` to the open while a retry is held: the line moves to the open,
 * the restore step keeps the retry held, and no held back-up explains it.
 */
const backUpWhileRetryHeld: TreeAction = {
  name: `hand-built BackedUp to open: ${TreeCoverage.BackUpRetryHeld}`,
  covers: [TreeCoverage.BackUpRetryHeld],
  weight: 1,
  apply: (model) => ({
    ...model,
    base: {
      ...movedTo(
        logged(model.base, [backedUp(new BackUpToOpen())]),
        new BackUpToOpen(),
        false,
      ),
      held: model.base.held,
    },
    expected: Option.none(),
  }),
}

/**
 * A `StepRetried` of the attempt no model launches while a back-up is held:
 * the line accepts no retry of it, so nothing moves and the back-up stays
 * held.
 */
const retryWhileBackUpHeld: TreeAction = {
  name: `hand-built StepRetried of ${opId(strayAttempt)}`,
  covers: [TreeCoverage.RetryBackUpHeld],
  weight: 1,
  apply: (model) => ({
    ...model,
    base: logged(model.base, [stepRetried(strayAttempt)]),
  }),
}

/** A back-up request to the open whose tree no model step keeps. */
const strayBackUpToOpen = new BackUpRequested({
  sessionId,
  target: new BackUpToOpen(),
  tree: strayTree,
  excludeDigest: hash,
  keepCount: false,
  note: "Back up to the open.",
})

/**
 * A back-up to the open requested and held, its tree differing from the
 * tree before, then a `StepRetried` of pending attempt n, which the line
 * accepts (F3 of review mxbo0bws-gnuxa2; ruling 4): n is withdrawn, the
 * back-up stays held, and no held retry explains the completion, so the
 * tree is unknown, neither the tree before nor the back-up's.
 */
const acceptedRetryWhileBackUpHeld = (n: number): TreeAction => {
  const covers = TreeCoverage.RetryAcceptedBackUpHeld
  return {
    name: `hand-built StepRetried of ${opId(n)}: ${covers}`,
    covers: [covers],
    weight: 1,
    apply: (model) => ({
      ...model,
      base: { ...retriedUnderBackUp(model, n), held: heldBackUp },
      expected: Option.none(),
    }),
  }
}

/** The back-up request to the open, held with no result yet. */
const heldBackUp = Option.some({
  request: strayBackUpToOpen,
  last: Option.none(),
})

/** The back-up to the open requested, then attempt n retried and withdrawn. */
const retriedUnderBackUp = (model: TreeModel, n: number) =>
  withdrawn(logged(model.base, [strayBackUpToOpen, stepRetried(n)]), n)

/** A target's name in a failure message. */
const targetName = (target: BackUpTarget) =>
  Schema.is(BackUpToOpen)(target) ? "open" : target.opId
