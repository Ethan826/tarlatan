// Dogfood-34 ruling 7 (owner answer Q3; design D4 and D7), the schedule
// after a correction that follows a stopped review, under the default
// policy: with an earlier usable review the next is `between` on
// `betweenScope` (Claude since-last); with none it is `first`, whole (Codex
// whole); with the stopped review as the gate, a later passing review
// still owes the gate, and close is refused for it. The correction counts
// against the limit. The log is the one 0.3.3 writes (no new event), so
// these logs fold under this build as under 0.3.3. Counterexamples: the
// stopped review taken as *last*; the gate counted as held; the correction
// not counted.
//
// Regression guard: `nextReview` and the fold are unchanged, so every case
// passes at the base (v0.3.3) too; the mutation "the stopped review taken
// as *last*" fails the second case.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  Crashed,
  MaxTurns,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { CloseKinds, SessionClose } from "../../src/domain/session.ts"
import { GateReviewOwed } from "../../src/features/command-rules.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { refusals } from "./command-fixtures.ts"
import {
  askedF1,
  claudeSince,
  codexWhole,
  reviewBatchI,
  reviewEnd,
} from "./gate-fixtures.ts"
import { correctionOf, due, implementedUnder } from "./policy-fixtures.ts"

const { Claude, Codex } = Clients
const { Whole, SinceLast } = ReviewScopes

/** The open session after `log`; none with no session open. */
const sessionAfter = (log: ReadonlyArray<ProjectEvent>) =>
  openSessionOf(foldSession(log).state)

/** What the schedule owes after `log`. */
const nextOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(sessionAfter(log), (session) => session.nextReview)

/** The corrections counted after `log`. */
const correctionsOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(sessionAfter(log), (session) => session.corrections)

const implemented = implementedUnder()

describe("the schedule after a correction of a stopped review", () => {
  it("is between on the between scope after an earlier usable review", () => {
    const log = [
      ...implemented,
      ...reviewBatchI(2, 1, codexWhole),
      ...askedF1(2),
      ...correctionOf(3, 2),
      ...reviewBatchI(4, 3, claudeSince),
      ...reviewEnd(4, new MaxTurns()),
      ...correctionOf(5, 4),
    ]
    expect(nextOf(log)).toEqual(due(Claude, SinceLast))
    expect(correctionsOf(log)).toEqual(Option.some(2))
  })

  it("is first, whole, when no review before it was usable", () => {
    const log = [
      ...implemented,
      ...reviewBatchI(2, 1, codexWhole),
      ...reviewEnd(2, new Unclassified()),
      ...correctionOf(3, 2),
    ]
    expect(nextOf(log)).toEqual(due(Codex, Whole))
    expect(correctionsOf(log)).toEqual(Option.some(1))
  })

  it("still owes a stopped gate after a later passing review", () => {
    const passed = [
      ...implemented,
      ...reviewBatchI(2, 1, codexWhole),
      ...askedF1(2),
      ...correctionOf(3, 2),
      ...reviewBatchI(4, 3, claudeSince),
      ...reviewEnd(4, new Success()),
    ]
    expect(nextOf(passed)).toEqual(due(Codex, Whole, true))
    const log = [
      ...passed,
      ...reviewBatchI(5, 4, codexWhole),
      ...reviewEnd(5, new Crashed({ signal: "SIGKILL" })),
      ...correctionOf(6, 5),
      ...reviewBatchI(7, 6, claudeSince),
      ...reviewEnd(7, new Success()),
    ]
    expect(nextOf(log)).toEqual(due(Codex, Whole, true))
    expect(
      Option.flatMap(sessionAfter(log), (session) => session.standingGate),
    ).toEqual(Option.none())
    expect(correctionsOf(log)).toEqual(Option.some(2))
    expect(
      refusals(new SessionClose({ how: CloseKinds.Finished }), log),
    ).toContainEqual(new GateReviewOwed({ gate: Codex }))
  })
})
