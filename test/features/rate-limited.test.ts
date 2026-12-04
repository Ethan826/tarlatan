// What status reports after a usage-limit cutoff (dogfood-13 owner ruling
// 4): the open session's last attempt when it finished `RateLimited` and
// the line stands on it, with its role, its windows and the back-up
// target, the preceding step or the open. Any other outcome, an
// unfinished attempt, a later attempt and a back-up away from it report
// none. Format's `back-up-command.ts` spells the target as the command.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  ChangesRequested,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import { rateLimitedAt } from "../../src/features/rate-limited.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { backUp, toAttempt, toOpen } from "./line-requests.ts"
import { finished, intended, opened, opId } from "./session-fixtures.ts"

/** What `rateLimitedAt` reports for the session these events open. */
const reportFor = (events: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(lineOf(events), rateLimitedAt)

const fiveHour = new RateLimited({ windows: [Windows.FiveHour] })
const weekly = new RateLimited({ windows: [Windows.Weekly] })

/** An implementation (1) that succeeded. */
const implemented: ReadonlyArray<ProjectEvent> = [
  opened(),
  intended(1),
  finished(1, new Success()),
]

/** An implementation (1) and a review (2) that asked for changes. */
const reviewed: ReadonlyArray<ProjectEvent> = [
  ...implemented,
  intended(2, Roles.Reviewer),
  finished(2, new ChangesRequested()),
]

describe("rateLimitedAt", () => {
  it("reports a rate-limited implementation with a back-up to the open", () => {
    expect(reportFor([opened(), intended(1), finished(1, fiveHour)])).toEqual(
      Option.some({
        opId: opId(1),
        role: Roles.Implementer,
        windows: [Windows.FiveHour],
        target: toOpen,
      }),
    )
  })

  it(
    "reports a rate-limited review with " + "a back-up to the implementation",
    () => {
      expect(
        reportFor([
          ...implemented,
          intended(2, Roles.Reviewer),
          finished(2, weekly),
        ]),
      ).toEqual(
        Option.some({
          opId: opId(2),
          role: Roles.Reviewer,
          windows: [Windows.Weekly],
          target: toAttempt(1),
        }),
      )
    },
  )

  it("reports a rate-limited correction with a back-up to the review", () => {
    expect(
      reportFor([
        ...reviewed,
        intended(3, Roles.Corrector),
        finished(3, new RateLimited({ windows: [] })),
      ]),
    ).toEqual(
      Option.some({
        opId: opId(3),
        role: Roles.Corrector,
        windows: [],
        target: toAttempt(2),
      }),
    )
  })

  it.each([new Success(), new Unclassified()])(
    "reports none after a %o implementation",
    (outcome) => {
      expect(reportFor([opened(), intended(1), finished(1, outcome)])).toEqual(
        Option.none(),
      )
    },
  )

  it(
    "reports none when the last attempt is a review that asked for " +
      "changes",
    () => {
      expect(reportFor(reviewed)).toEqual(Option.none())
    },
  )

  it(
    "reports none when a later attempt succeeded after a rate-limited " +
      "one was backed up",
    () => {
      const cutOff = [
        ...implemented,
        intended(2, Roles.Reviewer),
        finished(2, fiveHour),
        ...backUp(toAttempt(1)),
      ]
      expect(
        reportFor([
          ...cutOff,
          intended(3, Roles.Reviewer),
          finished(3, new ChangesRequested()),
        ]),
      ).toEqual(Option.none())
    },
  )

  it(
    "reports none once a later attempt is intended on the rate-limited " +
      "one, with no back-up between",
    () => {
      const cutOff = [
        ...implemented,
        intended(2, Roles.Reviewer),
        finished(2, fiveHour),
      ]
      expect(reportFor(cutOff)).toEqual(
        Option.some({
          opId: opId(2),
          role: Roles.Reviewer,
          windows: [Windows.FiveHour],
          target: toAttempt(1),
        }),
      )
      expect(reportFor([...cutOff, intended(3, Roles.Corrector)])).toEqual(
        Option.none(),
      )
      expect(
        reportFor([
          ...cutOff,
          intended(3, Roles.Corrector),
          finished(3, new Success()),
        ]),
      ).toEqual(Option.none())
    },
  )

  it("reports none while the last attempt is unfinished", () => {
    expect(reportFor([...reviewed, intended(3, Roles.Corrector)])).toEqual(
      Option.none(),
    )
  })

  it("reports none after a back-up away from the rate-limited attempt", () => {
    const cutOff = [
      ...reviewed,
      intended(3, Roles.Corrector),
      finished(3, fiveHour),
    ]
    expect(reportFor([...cutOff, ...backUp(toAttempt(2))])).toEqual(
      Option.none(),
    )
    expect(
      reportFor([
        opened(),
        intended(1),
        finished(1, fiveHour),
        ...backUp(toOpen),
      ]),
    ).toEqual(Option.none())
  })

  it("reports none with no session open", () => {
    expect(reportFor([])).toEqual(Option.none())
  })
})
