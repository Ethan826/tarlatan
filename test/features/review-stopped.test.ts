// Dogfood-32 ruling 4, the decisions apart from their wiring, as owner
// rulings R5 and R8 of dogfood-33 refine them. A review whose final
// message holds the marker gets the incomplete notice whatever unusable
// outcome it was recorded: `Unclassified` for any reason (a malformed
// line, a non-zero exit, a block that does not decode), `Crashed`,
// `RateLimited` or `MaxTurns` (R8). `stoppedReviewAt` gives the line's
// last attempt when it is such a review the position stands on, with the
// latest back-up target before it; none after a later attempt or a
// back-up, for another role or a usable outcome. Counterexamples: the
// notice withheld because a signal, a usage limit or max turns decided
// the outcome (dogfood-32's rule before R8).
//
// New behavior, no base stub: the module is new, so each case fails at
// its import there.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import { MalformedFindings } from "../../src/domain/findings.ts"
import {
  ChangesRequested,
  Crashed,
  MaxTurns,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  markerNoticed,
  stoppedReviewAt,
} from "../../src/features/review-stopped.ts"
import { classifyAttempt } from "../../src/features/step-outcome.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { backUp, toAttempt, toOpen } from "./line-requests.ts"
import { finished, intended, opened, opId } from "./session-fixtures.ts"
import {
  claudeResult,
  claudeSuccess,
  codex,
  exitedWith,
  killedBy,
} from "./step-outcome-fixtures.ts"

/**
 * The findings of a reviewer's final message that holds the marker: always
 * malformed (dogfood-26 ruling 11), whatever its block holds.
 */
const marked = Option.some(
  Result.fail(new MalformedFindings({ reason: "Review incomplete: x" })),
)

/** Whether a marked review that ended as `exit` with `client` is noticed. */
const noticedFor = (
  exit: Parameters<typeof classifyAttempt>[1],
  client: Parameters<typeof classifyAttempt>[2]["client"],
) =>
  markerNoticed(
    classifyAttempt(Roles.Reviewer, exit, { client, findings: marked }),
  )

/** A clean Codex run. */
const cleanCodex = codex(true, false)

// Owner ruling R5 (dogfood-33) replaced dogfood-32's `stoppedByMarker`:
// a marked review is noticed whenever it is recorded `Unclassified`,
// whatever else made it so. Owner ruling R8 extends it to a signal, a
// usage limit or max turns, which still decide the outcome first: the
// marker decides the notice, not the outcome.
describe("markerNoticed", () => {
  it("holds for a marked review of a clean Codex or Claude run", () => {
    expect(noticedFor(exitedWith(0), cleanCodex)).toBe(true)
    expect(noticedFor(exitedWith(0), claudeSuccess)).toBe(true)
  })

  it("holds when a malformed line, an exit or no turn made it so", () => {
    expect(noticedFor(exitedWith(1), cleanCodex)).toBe(true)
    expect(noticedFor(exitedWith(0), codex(true, false, ["bad"]))).toBe(true)
    expect(noticedFor(exitedWith(0), codex(false, false))).toBe(true)
  })

  it("holds when a signal, the usage limit or max turns decides (R8)", () => {
    expect(noticedFor(killedBy("SIGKILL"), cleanCodex)).toBe(true)
    expect(noticedFor(exitedWith(0), codex(true, true, [], true))).toBe(true)
    expect(
      noticedFor(
        exitedWith(0),
        claudeResult({ subtype: "error_max_turns", is_error: true }),
      ),
    ).toBe(true)
  })

  it("holds for every unusable outcome, not a usable one (R8)", () => {
    expect(markerNoticed(new Unclassified())).toBe(true)
    expect(markerNoticed(new Crashed({ signal: "SIGKILL" }))).toBe(true)
    expect(markerNoticed(new RateLimited({ windows: [] }))).toBe(true)
    expect(markerNoticed(new MaxTurns())).toBe(true)
    expect(markerNoticed(new Success())).toBe(false)
    expect(markerNoticed(new ChangesRequested())).toBe(false)
  })
})

/** An implementation (1) and a review (2) that stopped. */
const stopped: ReadonlyArray<ProjectEvent> = [
  opened(),
  intended(1),
  finished(1, new Success()),
  intended(2, Roles.Reviewer),
  finished(2, new Unclassified()),
]

/** What `stoppedReviewAt` reports for the session these events open. */
const reportFor = (events: ReadonlyArray<ProjectEvent>) =>
  Option.flatMap(lineOf(events), stoppedReviewAt)

describe("stoppedReviewAt", () => {
  it("reports the last review with the back-up to the step before", () => {
    expect(reportFor(stopped)).toEqual(
      Option.some({ opId: opId(2), target: toAttempt(1) }),
    )
  })

  it("reports the back-up to the open for a review right after it", () => {
    expect(
      reportFor([
        opened(),
        intended(1, Roles.Reviewer),
        finished(1, new Unclassified()),
      ]),
    ).toEqual(Option.some({ opId: opId(1), target: toOpen }))
  })

  it("reports none after a back-up away from it", () => {
    expect(reportFor([...stopped, ...backUp(toAttempt(1))])).toEqual(
      Option.none(),
    )
  })

  it("reports none for a usable review or an unfinished one", () => {
    expect(
      reportFor([
        opened(),
        intended(1),
        finished(1, new Success()),
        intended(2, Roles.Reviewer),
        finished(2, new Success()),
      ]),
    ).toEqual(Option.none())
    expect(reportFor(stopped.slice(0, -1))).toEqual(Option.none())
  })

  it("reports a review that crashed, hit the limit or max turns (R8)", () => {
    const outcomes = [
      new Crashed({ signal: "SIGKILL" }),
      new RateLimited({ windows: [] }),
      new MaxTurns(),
    ]
    outcomes.forEach((outcome) => {
      const events = [...stopped.slice(0, -1), finished(2, outcome)]
      expect(reportFor(events)).toEqual(
        Option.some({ opId: opId(2), target: toAttempt(1) }),
      )
    })
  })

  it("reports none for an unclassified implementation", () => {
    expect(
      reportFor([opened(), intended(1), finished(1, new Unclassified())]),
    ).toEqual(Option.none())
  })
})
