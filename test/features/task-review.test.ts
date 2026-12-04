// What a task review decides (dogfood-17 owner rulings 2, 3 and 5), as
// pure functions: findings are present exactly when the outcome is usable
// for a reviewer and the block decoded, so a rate-limited review, which no
// Codex run is classified as today, carries none even with a valid block,
// and `Success` carries an empty list; a brief fits one argument up to
// 131071 bytes; the task review events of a log are read in order. Task
// history folds letter case on every volume (owner ruling R4, F1), and a
// printed failure names the brief's copy in place of the brief (F2).
import { describe, it, expect } from "@effect/vitest"
import { Option, Result } from "effect"
import { recordedFindings } from "../../src/features/task-review-log.ts"
import {
  RateLimited,
  Crashed,
  Unclassified,
  Success,
  ChangesRequested,
} from "../../src/domain/outcomes.ts"
import {
  NoFindingsBlock,
  MalformedFindings,
} from "../../src/domain/findings.ts"

const finding = {
  id: "F1",
  severity: "major",
  file: Option.none(),
  summary: "Missing a fact.",
}

describe("recordedFindings", () => {
  it(
    "is absent for a rate-limited, crashed or unclassified review, even " +
      "with a valid block",
    () => {
      const decoded = Option.some(Result.succeed([finding]))
      expect(
        recordedFindings(new RateLimited({ windows: [] }), decoded),
      ).toEqual(Option.none())
      expect(
        recordedFindings(new Crashed({ signal: "SIGKILL" }), decoded),
      ).toEqual(Option.none())
      expect(recordedFindings(new Unclassified(), decoded)).toEqual(
        Option.none(),
      )
    },
  )

  it(
    "is an empty list for Success and the findings for ChangesRequested, " +
      "never none in their place",
    () => {
      expect(
        recordedFindings(new Success(), Option.some(Result.succeed([]))),
      ).toEqual(Option.some([]))
      expect(
        recordedFindings(
          new ChangesRequested(),
          Option.some(Result.succeed([finding])),
        ),
      ).toEqual(Option.some([finding]))
    },
  )

  it("is absent when no block decoded", () => {
    expect(recordedFindings(new Success(), Option.none())).toEqual(
      Option.none(),
    )
    expect(
      recordedFindings(
        new Success(),
        Option.some(Result.fail(new NoFindingsBlock())),
      ),
    ).toEqual(Option.none())
    expect(
      recordedFindings(
        new ChangesRequested(),
        Option.some(Result.fail(new MalformedFindings({ reason: "x" }))),
      ),
    ).toEqual(Option.none())
  })
})
