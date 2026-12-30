// The checks of fact 8 at one step of a generated history (dogfood-56):
// the fold's current change list equals the oracle's, and the four claims
// of "Ruling 8: claims and limits" hold, judged from the generated contents
// and events and the model's own line, without the code that computes
// lists or states. A change is not in the list of a tree current before it
// was logged, unless it ended on that tree; it is in the list right after
// it is logged, and never twice; a settlement in force cites a usable
// review on the current line, launched after the change, handed exactly
// the current tree and ending on it with its end kept (coordinator ruling
// A); and none is in force on the tree its finding was raised against, nor
// while the model holds a restore (R10 point 2). Each settlement is one
// ruling 7 accepts. change-lists-property.test.ts runs them over the
// current-tree model's histories (settlement-history.ts), and
// settle-elsewhere-property.test.ts over dogfood-55's, extended with
// settling changes (settle-elsewhere-history.ts; review my943vyd-qvyyy3 F2).
import { expect } from "@effect/vitest"
import { Option, Schema } from "effect"
import { ChangeRecorded, Intended } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  isAwaiting,
  isInForce,
  SettlementInForce,
  type SettlementShown,
} from "../../src/domain/settlement-events.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { currentChangeList, foldSession } from "../../src/features/session.ts"
import { settlementsIn } from "../../src/features/settlement-awaited.ts"
import { isUsable, modelCurrent } from "./session-model-launch.ts"
import { attemptN } from "./session-model-state.ts"
import { opId } from "./session-fixtures.ts"
import type { SettleStep } from "./settlement-history.ts"
import { refusedSettlements } from "./settlement-history-paths.ts"
import { handedTreeIn, keptEndIn } from "./settlement-history-trees.ts"

/** What a fixed run may have to reach at least once. */
export const Covered = {
  Undo: "an undoing edit",
  InForce: "a settlement in force",
  Awaiting: "a settlement awaiting a review",
  Lapsed: "a lapsed settlement",
  ReviewEndMissing: "a review whose end tree was not kept",
  ReviewEndMoved: "a review whose end tree differs from its handed tree",
  EditEndUnknown: "a usable edit whose end tree was not kept",
  Held: "a settlement while a restore is pending",
} as const

/**
 * The kinds of end `step` reaches by its name, which the model's launch
 * gives as `<role>: <ending>, end <kept|missing|moved>`: a review's end
 * not kept or moved (coordinator ruling A), and an implementation's or a
 * correction's usable end not kept, which leaves the tree unknown (R4).
 */
const endKinds = (step: SettleStep): ReadonlyArray<string> => {
  const review = step.name.startsWith(`${Roles.Reviewer}:`)
  const missing = step.name.endsWith(", end missing")
  const moved = step.name.endsWith(", end moved")
  const unknown = Option.isNone(step.content)
  return [
    ...(review && missing ? [Covered.ReviewEndMissing] : []),
    ...(review && moved ? [Covered.ReviewEndMoved] : []),
    ...(!review && missing && unknown ? [Covered.EditEndUnknown] : []),
  ]
}

/** The settlements the fold gives after `step`. */
export const settlementsAt = (
  step: Pick<SettleStep, "events">,
): ReadonlyArray<SettlementShown> =>
  Option.match(openSessionOf(foldSession(step.events).state), {
    onNone: () => [],
    onSome: settlementsIn,
  })

/** The index of the first event of `step`'s log `matches` accepts. */
const indexIn = (
  step: SettleStep,
  matches: (event: SettleStep["events"][number]) => boolean,
) => step.events.findIndex(matches)

/** Whether review `reviewOpId` is usable and on the model's current line. */
const onModelLine = (step: SettleStep, reviewOpId: OpId) =>
  modelCurrent(step.model.base).some((n) =>
    Option.exists(
      attemptN(step.model.base, n),
      (attempt) =>
        opId(n) === reviewOpId &&
        attempt.role === Roles.Reviewer &&
        isUsable(attempt),
    ),
  )

/** Claims 1 and 2 at `step`, on the fold's `list`. */
const listClaims = (step: SettleStep, list: ReadonlyArray<OpId>) => {
  expect(new Set(list).size, step.name).toBe(list.length)
  if (Option.isSome(step.made))
    expect(list, step.name).toContain(step.made.value)
  step.changes.forEach((made) => {
    const wasCurrent = made.before.some((before) =>
      Option.exists(before, (tree) => Option.contains(step.content, tree)),
    )
    if (wasCurrent && !Option.contains(step.content, made.to))
      expect(list, step.name).not.toContain(made.opId)
  })
}

/** Claims 3 and 4 for one settlement in force at `step`. */
const inForceClaims = (step: SettleStep, shown: SettlementShown) => {
  if (!Schema.is(SettlementInForce)(shown.state)) return
  const cited = shown.state.reviewOpId
  expect(onModelLine(step, cited), step.name).toBe(true)
  const launched = indexIn(
    step,
    (event) => Schema.is(Intended)(event) && event.opId === cited,
  )
  const changed = indexIn(
    step,
    (event) =>
      Schema.is(ChangeRecorded)(event) &&
      event.opId === shown.settled.changeOpId,
  )
  expect(launched, step.name).toBeGreaterThan(changed)
  expect(handedTreeIn(step.events, cited), step.name).toEqual(step.content)
  expect(keptEndIn(step.events, cited), step.name).toEqual(step.content)
  const raised = handedTreeIn(step.events, shown.settled.reviewOpId)
  expect(
    Option.exists(raised, (tree) => Option.contains(step.content, tree)),
    step.name,
  ).toBe(false)
}

/**
 * While the model holds a restore at `step`, no settlement is in force,
 * since the worktree may differ from the current tree (R10 point 2);
 * returns the kind it reached, if any settlement was there to judge.
 */
const heldClaim = (
  step: SettleStep,
  settlements: ReadonlyArray<SettlementShown>,
): ReadonlyArray<string> => {
  if (Option.isNone(step.model.base.held)) return []
  settlements.forEach((shown) => {
    expect(isInForce(shown.state), step.name).toBe(false)
  })
  return settlements.length > 0 ? [Covered.Held] : []
}

/** What a settlement's state covers. */
const coveredBy = (shown: SettlementShown): string =>
  isInForce(shown.state)
    ? Covered.InForce
    : isAwaiting(shown.state)
      ? Covered.Awaiting
      : Covered.Lapsed

/**
 * Checks fact 8 at `step`: the fold's list equals the oracle's, every
 * settlement is one ruling 7 accepts, and the four claims hold; returns
 * the kinds of {@link Covered} the step reached.
 */
export const stepChecked = (step: SettleStep): ReadonlyArray<string> => {
  const list = Option.getOrElse(currentChangeList(step.events), () => [])
  expect(list, step.name).toEqual(step.expected)
  expect(refusedSettlements(step.events), step.name).toEqual([])
  listClaims(step, list)
  if (Option.isNone(step.content)) expect(step.expected, step.name).toEqual([])
  const settlements = settlementsAt(step)
  settlements.forEach((shown) => {
    inForceClaims(step, shown)
  })
  return [
    ...(step.name.startsWith("undo") ? [Covered.Undo] : []),
    ...endKinds(step),
    ...settlements.map(coveredBy),
    ...heldClaim(step, settlements),
  ]
}
