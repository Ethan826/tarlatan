// `review`'s rules under the schedule and the gate (client selection
// design, "Launch", "When `review` may run"; dogfood-23 owner rulings 4, 6
// and 21): a departure needs a reason and a reason a departure, since-last
// needs a usable review on the line, each judged from the log and the
// flags alone (`logRefusals`); after a passing gate review `review` is
// refused with `NoReviewOwed` unless it re-reviews after an overrule; the
// gate-owed review takes the current tree, not the reviewed one, even when
// an overrule also allows a re-review, and still refuses an unlogged edit.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Review } from "../../src/domain/session.ts"
import {
  DepartureNeedsReason,
  NoDeparture,
  NoReviewedTree,
  NoReviewOwed,
} from "../../src/features/command-rules.ts"
import { noReviewOwedNext } from "../../src/features/command-refusals-gate.ts"
import { logRefusals } from "../../src/features/command-rules-restore.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  codex,
  decide,
  drift,
  good,
  implemented,
  keptOnTreeA,
  observed,
  ok,
  refusals,
} from "./command-fixtures.ts"
import {
  askedF1,
  claudeSince,
  codexWhole,
  reviewBatchI,
  reviewEnd,
} from "./gate-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import {
  approved,
  finished,
  intended,
  launched,
  opId,
  treeA,
  treeB,
} from "./session-fixtures.ts"

const claude = { ...good, provider: Clients.Claude }
const atA = { ...codex, snapshot: observed(treeA) }
const atB = { ...codex, snapshot: observed(treeB) }
const reason = Option.some("Codex is near its window's end")
const toClaude = Option.some(Clients.Claude)
const sinceLast = Option.some(ReviewScopes.SinceLast)

/** The schedule the legacy map names, as a refusal records it. */
const scheduled = {
  client: Clients.Codex,
  scope: Option.some(ReviewScopes.Whole),
}

/** Correction 3 of review 2, finished usable, its end kept on treeA. */
const corrected = (log: ReadonlyArray<ProjectEvent>) => [
  ...log,
  approved(2, Roles.Corrector),
  intended(3, Roles.Corrector),
  launched(3),
  finished(3, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(3) })),
]

const codexAsked = [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole, treeA),
  ...askedF1(2),
]
const codexPassed = [
  ...implemented,
  ...reviewBatchI(2, 1, codexWhole, treeA),
  ...reviewEnd(2, new Success()),
]
const claudePassed = [
  ...corrected(codexAsked),
  ...reviewBatchI(4, 3, claudeSince, treeB, treeA),
  ...reviewEnd(4, new Success()),
]

describe("review's departures", () => {
  it("refuses a client departure without a reason, naming the schedule", () => {
    const review = new Review({ client: toClaude })
    expect(refusals(review, implemented, claude)).toEqual([
      new DepartureNeedsReason({ scheduled }),
    ])
    const state = foldSession(implemented).state
    const presumed = presumedChecks(Clients.Claude, true)
    expect(logRefusals(review, state, presumed)).toEqual([
      new DepartureNeedsReason({ scheduled }),
    ])
  })

  it("allows a departure with a reason, and refuses a reason alone", () => {
    expect(
      decide(new Review({ client: toClaude, reason }), implemented, claude),
    ).toEqual(ok)
    const toCodex = Option.some(Clients.Codex)
    const noDeparture = new Review({ client: toCodex, reason })
    expect(refusals(noDeparture, implemented, codex)).toEqual([
      new NoDeparture(),
    ])
  })

  it("refuses since-last before any usable review, even with a reason", () => {
    const review = new Review({ scope: sinceLast, reason })
    expect(refusals(review, implemented, codex)).toEqual([new NoReviewedTree()])
  })

  it("allows a scope-only departure once a review gave a base", () => {
    const review = new Review({ scope: sinceLast, reason })
    expect(decide(review, corrected(codexAsked), codex)).toEqual(ok)
  })

  it("allows a flagless review as the schedule's", () => {
    expect(decide(new Review(), implemented, codex)).toEqual(ok)
  })
})

describe("review once the session awaits close", () => {
  it("is refused with NoReviewOwed after a passing gate review", () => {
    expect(refusals(new Review(), codexPassed, codex)).toEqual([
      new NoReviewOwed({ next: noReviewOwedNext }),
    ])
  })

  it("is refused with NoReviewOwed from the log alone (F2)", () => {
    const state = foldSession(codexPassed).state
    const presumed = presumedChecks(Clients.Codex, true)
    expect(logRefusals(new Review(), state, presumed)).toEqual([
      new NoReviewOwed({ next: noReviewOwedNext }),
    ])
  })

  it("refuses no re-review after an overrule from the log alone", () => {
    const allOverruled = [...codexAsked, ...overruled(2, "F1", 1)]
    const state = foldSession(allOverruled).state
    const presumed = presumedChecks(Clients.Codex, true)
    expect(logRefusals(new Review(), state, presumed)).toEqual([])
  })

  it("re-reviews after an overrule of the gate's findings, as today", () => {
    const allOverruled = [...codexAsked, ...overruled(2, "F1", 1)]
    expect(decide(new Review(), allOverruled, codex)).toEqual(ok)
  })

  it("runs the gate review on the current tree, refusing drift", () => {
    expect(decide(new Review(), claudePassed, atA)).toEqual(ok)
    expect(refusals(new Review(), claudePassed, atB)).toEqual([drift(treeB)])
  })

  it(
    "takes the current tree when an overrule also allows a re-review, and " +
      "refuses an unlogged edit with Drift",
    () => {
      const claudeAsked = [
        ...corrected(codexAsked),
        ...reviewBatchI(4, 3, claudeSince, treeB, treeA),
        ...reviewEnd(4, new ChangesRequested(), Option.some(["F1"])),
        ...overruled(4, "F1", 1),
      ]
      expect(decide(new Review(), claudeAsked, atA)).toEqual(ok)
      expect(refusals(new Review(), claudeAsked, atB)).toEqual([drift(treeB)])
    },
  )
})
