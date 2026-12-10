// `tl check` whose command passes its limit, through Program over a real
// repository (dogfood-35): it prints `NotRun(TimedOut)` with the entry's
// own `TimedOut` and appends what a `Failed` check appends, `CheckEnded`
// holding `Failed`; the gate refuses `review` and `close --finished` with
// exactly `CheckRequired` naming the tree until a later completed check or
// a waiver, which `tl check` (no `--again`) and `tl check waive` are
// admitted to give; after an earlier completed check and a later timeout,
// both are refused with `AlreadyChecked` naming the earlier one; status
// shows the timeout as `latest` and only a completed check as `satisfied`.
// New behavior, failing on the base (which prints `Failed`, satisfies the
// gate with it and refuses a second check), except where marked.
// Counterexamples: the timed-out check satisfying the gate, refusing a
// check, or standing in status; `NotRun(TimedOut)` appended.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { Failed, TimedOut } from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { LauncherRecorded } from "../../src/domain/launcher.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { CloseKinds, Review } from "../../src/domain/session.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { timedOutRead } from "../features/check-timed-out-fixtures.ts"
import {
  checkFailed,
  checkPassed,
  checkWaived,
  currentTreeOf,
  editLogged,
  refusedExactly,
  requiredOn,
  withChecks,
} from "./check-gate-steps.ts"
import { checkTimedOut, shownChecksOf } from "./check-timed-out-steps.ts"
import { reviewCommand } from "./gate-steps.ts"
import { afterImplement, finished, reviewed } from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** A flagless review with no reviewer queued: it must not launch. */
const plainReview = (harness: Harness) => reviewCommand(harness, new Review())

/** The events `step` appends to `harness`'s log. */
const appendedBy = <A, E>(harness: Harness, step: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const before = (yield* eventsOf(harness)).length
    const result = yield* step
    const events = (yield* eventsOf(harness)).slice(before)
    return { result, events }
  })

/**
 * What the test compares of an appended event: its kind and the payload
 * that does not name its op or its ending.
 */
const comparable = (event: ProjectEvent) =>
  Schema.is(CheckEnded)(event)
    ? { kind: "end", outcome: event.outcome }
    : Schema.is(CheckCommandRecorded)(event)
      ? { kind: "entry", index: event.index, name: event.name }
      : Schema.is(CheckIntended)(event)
        ? { kind: "intent", tree: event.tree, again: event.again }
        : Schema.is(LauncherRecorded)(event)
          ? { kind: "launcher" }
          : Schema.is(CheckCommandStarted)(event)
            ? { kind: "started", index: event.index }
            : { kind: "other", event }

const printsAndAppends = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const tree = yield* currentTreeOf(harness)
    const timed = yield* appendedBy(harness, checkTimedOut(harness))
    expect(timed.result.outcome).toEqual(timedOutRead)
    expect(timed.result.tree).toBe(tree)
    expect(timed.result.commands).toMatchObject([
      { name: "test", ending: new TimedOut() },
    ])
    const ended = timed.events.filter(Schema.is(CheckEnded))
    expect(ended.map((each) => each.outcome)).toEqual([new Failed()])
    const failed = yield* appendedBy(harness, checkFailed(harness))
    expect(failed.result.outcome).toEqual(new Failed())
    expect(timed.events.map(comparable)).toEqual(failed.events.map(comparable))
    const all = (yield* eventsOf(harness)).filter(Schema.is(CheckEnded))
    expect(all.map((each) => each.outcome)).toEqual([
      new Failed(),
      new Failed(),
    ])
  })

const reviewGatedUntilCheck = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const tree = yield* currentTreeOf(harness)
    yield* checkTimedOut(harness)
    yield* refusedExactly(harness, plainReview(harness), [requiredOn(tree)])
    const later = yield* checkFailed(harness)
    expect(later.tree).toBe(tree)
    yield* reviewed(harness, codexReviewClean)
  })

const reviewGatedUntilWaiver = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const tree = yield* currentTreeOf(harness)
    yield* checkTimedOut(harness)
    yield* refusedExactly(harness, plainReview(harness), [requiredOn(tree)])
    const waiver = yield* checkWaived(harness)
    expect(waiver.tree).toBe(tree)
    yield* reviewed(harness, codexReviewClean)
  })

const closeGatedUntilCheck = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
    const logged = yield* editLogged(harness, "owner.txt", "By hand.\n")
    const timed = yield* checkTimedOut(harness)
    expect(timed.tree).toBe(logged.to)
    yield* refusedExactly(harness, finished(harness), [requiredOn(logged.to)])
    const later = yield* checkFailed(harness)
    const closed = yield* finished(harness)
    expect(closed.how).toBe(CloseKinds.Finished)
    const shown = Option.map(closed.check, (item) => [item.opId, item.tree])
    expect(shown).toEqual(Option.some([later.opId, logged.to]))
  })

const earlierCheckNamed = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const first = yield* checkPassed(harness)
    const timed = yield* checkTimedOut(harness, true)
    expect(timed.tree).toBe(first.tree)
    const named = [{ _tag: "AlreadyChecked", opId: first.opId }]
    expect(yield* Effect.flip(checkPassed(harness))).toMatchObject({
      reasons: named,
    })
    expect(yield* Effect.flip(checkWaived(harness))).toMatchObject({
      reasons: named,
    })
  })

const statusShowsReadOutcome = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const timed = yield* checkTimedOut(harness)
    const alone = yield* shownChecksOf(harness)
    expect(alone).toMatchObject({
      latest: {
        _tag: "ShownCheck",
        opId: timed.opId,
        outcome: { _tag: "NotRun", reason: "TimedOut" },
        entries: [{ name: "test", ending: { _tag: "TimedOut" } }],
      },
    })
    expect(alone).not.toHaveProperty("satisfied")
    const later = yield* checkPassed(harness)
    const again = yield* checkTimedOut(harness, true)
    expect(yield* shownChecksOf(harness)).toMatchObject({
      latest: { opId: again.opId, outcome: { reason: "TimedOut" } },
      satisfied: { opId: later.opId, outcome: { _tag: "Passed" } },
    })
  })

/** A test over a real repository. */
const inRepository = (
  name: string,
  steps: (harness: Harness) => Effect.Effect<void, unknown>,
) => {
  it.effect(
    name,
    () => withHarness({ repository: true }, steps),
    repositoryHarnessMillis,
  )
}

describe("a check whose command timed out (dogfood-35)", () => {
  inRepository(
    "prints NotRun(TimedOut) and appends what a Failed check does",
    printsAndAppends,
  )
  inRepository(
    "gates review until a later check, admitted without --again",
    reviewGatedUntilCheck,
  )
  inRepository(
    "gates review until a waiver, which it admits",
    reviewGatedUntilWaiver,
  )
  inRepository(
    "gates close --finished on the exact tree until a later check",
    closeGatedUntilCheck,
  )
  inRepository(
    "refuses check and waive naming the earlier completed check",
    earlierCheckNamed,
  )
  inRepository(
    "shows the timeout as latest and only a completed check satisfied",
    statusShowsReadOutcome,
  )
})
