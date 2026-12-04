// The review the session awaits and the last attempt as `next` shows them:
// which review is awaited, each finding with its qualified id, severity and
// whether it was overruled, and the last attempt's outcome and usability.
import { describe, it, expect } from "@effect/vitest"
import {
  awaitedReviewOf,
  awaitedReview,
  lastAttemptOnLine,
} from "../../src/features/next.ts"
import {
  implemented,
  changesAsked,
  reviewClean,
  corrected,
  twiceCorrected,
  implementing,
  implementCrashed,
} from "./command-fixtures.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { Option } from "effect"
import { opId } from "./session-fixtures.ts"
import { backUp, toAttempt } from "./line-requests.ts"
import { recorded, overruled } from "./rulings-fixtures.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  Success,
  Crashed,
  ChangesRequested,
} from "../../src/domain/outcomes.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { stateOf } from "./next-fixtures.ts"

const sessionOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrUndefined(openSessionOf(stateOf(log)))

describe("the awaited review and the last attempt", () => {
  it(
    "is the review whose correction the state awaits, else the last " +
      "review on the line",
    () => {
      expect(
        awaitedReviewOf(stateOf(implemented), lineOf(implemented)),
      ).toEqual(Option.none())
      expect(
        awaitedReviewOf(stateOf(changesAsked), lineOf(changesAsked)),
      ).toEqual(Option.some(opId(2)))
      expect(
        awaitedReviewOf(stateOf(reviewClean), lineOf(reviewClean)),
      ).toEqual(Option.some(opId(2)))
      expect(awaitedReviewOf(stateOf(corrected), lineOf(corrected))).toEqual(
        Option.some(opId(2)),
      )
      expect(
        awaitedReviewOf(stateOf(twiceCorrected), lineOf(twiceCorrected)),
      ).toEqual(Option.some(opId(6)))
      const backedUp = [...twiceCorrected, ...backUp(toAttempt(2))]
      expect(awaitedReviewOf(stateOf(backedUp), lineOf(backedUp))).toEqual(
        Option.some(opId(2)),
      )
    },
  )

  it(
    "shows each finding with its qualified id, severity and whether it " +
      "is overruled",
    () => {
      const log = [
        ...changesAsked,
        recorded(2, ["F1", "R2:F1"]),
        ...overruled(2, "F1", 1),
      ]
      expect(
        Option.map(Option.fromNullishOr(sessionOf(log)), (session) =>
          awaitedReview(session, opId(2)),
        ),
      ).toEqual(
        Option.some({
          opId: opId(2),
          findings: [
            { qualifiedId: "op-2:F1", severity: "major", overruled: true },
            { qualifiedId: "op-2:R2:F1", severity: "major", overruled: false },
          ],
        }),
      )
    },
  )

  it(
    "is the attempt at the line's position, with its outcome and whether " +
      "it is usable",
    () => {
      const lastOf = (log: ReadonlyArray<ProjectEvent>) =>
        Option.flatMap(lineOf(log), lastAttemptOnLine)
      expect(lastOf(implementing)).toEqual(Option.none())
      expect(lastOf(implemented)).toEqual(
        Option.some({
          role: Roles.Implementer,
          opId: opId(1),
          outcome: new Success(),
          usable: true,
        }),
      )
      expect(lastOf(implementCrashed)).toEqual(
        Option.some({
          role: Roles.Implementer,
          opId: opId(1),
          outcome: new Crashed({ signal: "SIGKILL" }),
          usable: false,
        }),
      )
      expect(lastOf([...twiceCorrected, ...backUp(toAttempt(2))])).toEqual(
        Option.some({
          role: Roles.Reviewer,
          opId: opId(2),
          outcome: new ChangesRequested(),
          usable: true,
        }),
      )
    },
  )
})
