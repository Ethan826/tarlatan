// Dogfood-32 ruling 4, the decisions apart from their wiring. A review is
// stopped by its marker only when, its findings block read without the
// marker, classification would give `Success` or `ChangesRequested`: the
// client ran cleanly and the block decodes. A signal, a malformed line, a
// usage limit, a non-zero exit or a block that does not decode decides the
// outcome first, and the review is not one. `stoppedReviewAt` gives the
// line's last attempt when it is an `Unclassified` review the position
// stands on, with the latest back-up target before it; none after a
// later attempt or a back-up, for another role or another outcome.
// Counterexample: the notice for a marker that is not why the review is
// `Unclassified`.
//
// New behavior, no base stub: the module is new, so each case fails at
// its import there.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result } from "effect"
import {
  MalformedFindings,
  NoFindingsBlock,
} from "../../src/domain/findings.ts"
import { Success, Unclassified } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  stoppedByMarker,
  stoppedReviewAt,
} from "../../src/features/review-stopped.ts"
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

/** A block holding no findings. */
const noFindings = Result.succeed([])

/** A block holding one finding. */
const oneFinding = Result.succeed([
  {
    id: "F1",
    severity: "major",
    file: Option.some("a.ts"),
    summary: "Wrong.",
  },
])

/** A clean Codex run. */
const cleanCodex = codex(true, false)

describe("stoppedByMarker", () => {
  it("holds for a clean Codex or Claude run whose block decodes", () => {
    expect(stoppedByMarker(exitedWith(0), cleanCodex, noFindings)).toBe(true)
    expect(stoppedByMarker(exitedWith(0), cleanCodex, oneFinding)).toBe(true)
    expect(stoppedByMarker(exitedWith(0), claudeSuccess, noFindings)).toBe(true)
  })

  it("fails when the block does not decode or is absent", () => {
    const malformed = Result.fail(new MalformedFindings({ reason: "no" }))
    const absent = Result.fail(new NoFindingsBlock())
    expect(stoppedByMarker(exitedWith(0), cleanCodex, malformed)).toBe(false)
    expect(stoppedByMarker(exitedWith(0), cleanCodex, absent)).toBe(false)
  })

  it("fails when the client's own end decides the outcome", () => {
    const run = (exit: Parameters<typeof stoppedByMarker>[0]) =>
      stoppedByMarker(exit, cleanCodex, noFindings)
    expect(run(killedBy("SIGKILL"))).toBe(false)
    expect(run(exitedWith(1))).toBe(false)
    expect(
      stoppedByMarker(exitedWith(0), codex(true, false, ["bad"]), noFindings),
    ).toBe(false)
    expect(
      stoppedByMarker(exitedWith(0), codex(true, true, [], true), noFindings),
    ).toBe(false)
    const noTurn = codex(false, false)
    expect(stoppedByMarker(exitedWith(0), noTurn, noFindings)).toBe(false)
    expect(
      stoppedByMarker(
        exitedWith(0),
        claudeResult({ subtype: "error_max_turns", is_error: true }),
        noFindings,
      ),
    ).toBe(false)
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

  it("reports none for an unclassified implementation", () => {
    expect(
      reportFor([opened(), intended(1), finished(1, new Unclassified())]),
    ).toEqual(Option.none())
  })
})
