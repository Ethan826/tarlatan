// `nextReview` on hand-built lines under the default policy (dogfood-24
// owner rulings 5 and 6): Codex first on the whole tree; after a correction
// Claude on the changes since the last review, also after a review that
// passed with every finding overruled (rule 2, design F3); after a passing
// non-gate review the gate, owed, on Codex whole; none while a gate stands.
// The departure rules read the recorded policy and a departure inherits the
// schedule's other half; `implement` and `correct` refuse `--client codex`
// and a reason with no departure. Counterexamples: scheduling the gate on
// an unverified correction; departures judged against the legacy map; a
// resolver resetting an omitted scope.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { NoReviewOwed } from "../../src/domain/next-review.ts"
import { Success } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Correct, Implement, Review } from "../../src/domain/session.ts"
import {
  departureRefusals,
  editingRefusals,
  reviewChoiceOf,
  scheduledReviewOf,
} from "../../src/features/command-rules-gate.ts"
import {
  DepartureNeedsReason,
  NoDeparture,
  NoEditingProfile,
} from "../../src/features/command-refusals-gate.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  askedF1,
  claudeSince,
  codexWhole,
  reviewBatchI,
  reviewEnd,
} from "./gate-fixtures.ts"
import { correctionOf, due, implementedUnder } from "./policy-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { treeA } from "./session-fixtures.ts"

/** What the schedule owes after `log`; none with no session open. */
const nextOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(
    openSessionOf(foldSession(log).state),
    (session) => session.nextReview,
  )

const { Claude, Codex } = Clients
const { Whole, SinceLast } = ReviewScopes
const implemented = implementedUnder()
const asked = [...implemented, ...reviewBatchI(2, 1, codexWhole), ...askedF1(2)]
const correctedOnce = [...asked, ...correctionOf(3, 2)]
const claudePassed = [
  ...correctedOnce,
  ...reviewBatchI(4, 3, claudeSince),
  ...reviewEnd(4, new Success()),
]

describe("nextReview under the default policy", () => {
  it("is Codex whole first, and Claude since-last after a correction", () => {
    expect(nextOf(implemented)).toEqual(due(Codex, Whole))
    expect(nextOf(asked)).toEqual(due(Claude, SinceLast))
    expect(nextOf(correctedOnce)).toEqual(due(Claude, SinceLast))
  })

  it("owes the gate after a passing Claude review, then nothing", () => {
    expect(nextOf(claudePassed)).toEqual(due(Codex, Whole, true))
    const gated = [
      ...claudePassed,
      ...reviewBatchI(5, 4, codexWhole, treeA),
      ...reviewEnd(5, new Success()),
    ]
    expect(nextOf(gated)).toEqual(Option.some(new NoReviewOwed()))
  })

  it("schedules the optional re-review as the gate client, whole", () => {
    const allOverruled = [...asked, ...overruled(2, "F1", 1)]
    expect(scheduledReviewOf(foldSession(allOverruled).state)).toEqual(
      Option.some({ client: Codex, scope: Whole }),
    )
  })

  it("is between, not the gate, after an all-overruled review (F3)", () => {
    const allOverruled = [...asked, ...overruled(2, "F1", 1)]
    expect(nextOf(allOverruled)).toEqual(Option.some(new NoReviewOwed()))
    const corrected = [...allOverruled, ...correctionOf(3, 2)]
    expect(nextOf(corrected)).toEqual(due(Claude, SinceLast))
  })
})

describe("departures against the recorded policy", () => {
  const stateAfterCorrection = foldSession(correctedOnce).state

  it("records the schedule as Claude since-last after a correction", () => {
    const departing = new Review({
      client: Option.some(Codex),
      scope: Option.some(Whole),
      reason: Option.some("x"),
    })
    expect(reviewChoiceOf(departing, stateAfterCorrection)).toEqual({
      scheduled: { client: Claude, scope: SinceLast },
      chosen: { client: Codex, scope: Whole },
    })
    const unreasoned = new Review({ client: Option.some(Codex) })
    expect(departureRefusals(unreasoned, stateAfterCorrection)).toEqual([
      new DepartureNeedsReason({
        scheduled: { client: Claude, scope: Option.some(SinceLast) },
      }),
    ])
  })

  it("inherits the schedule's other half for an omitted flag", () => {
    const clientOnly = new Review({
      client: Option.some(Codex),
      reason: Option.some("x"),
    })
    expect(reviewChoiceOf(clientOnly, stateAfterCorrection).chosen).toEqual({
      client: Codex,
      scope: SinceLast,
    })
    const scopeOnly = new Review({
      scope: Option.some(Whole),
      reason: Option.some("x"),
    })
    expect(reviewChoiceOf(scopeOnly, stateAfterCorrection).chosen).toEqual({
      client: Claude,
      scope: Whole,
    })
  })

  it("takes the owed gate flagless, with no departure", () => {
    const owed = foldSession(claudePassed).state
    expect(reviewChoiceOf(new Review(), owed)).toEqual({
      scheduled: { client: Codex, scope: Whole },
      chosen: { client: Codex, scope: Whole },
    })
    expect(departureRefusals(new Review(), owed)).toEqual([])
  })
})

describe("implement's and correct's --client (ruling 7)", () => {
  it("refuses Codex and a reason with no departure, nothing else", () => {
    const codex = Option.some(Codex)
    expect(editingRefusals(new Implement({ client: codex }))).toEqual([
      new NoEditingProfile({ client: Codex }),
    ])
    expect(editingRefusals(new Correct({ client: codex }))).toEqual([
      new NoEditingProfile({ client: Codex }),
    ])
    const reason = Option.some("x")
    expect(
      editingRefusals(new Implement({ client: Option.some(Claude), reason })),
    ).toEqual([new NoDeparture()])
    expect(editingRefusals(new Correct({ reason }))).toEqual([
      new NoDeparture(),
    ])
    expect(
      editingRefusals(new Implement({ client: Option.some(Claude) })),
    ).toEqual([])
    expect(editingRefusals(new Correct())).toEqual([])
  })
})
