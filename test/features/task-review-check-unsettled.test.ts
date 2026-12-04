// The unsettled findings: a ruling in force settles a finding, a superseded
// ruling does not, and a ruling matches by qualified id.
import { describe, it, expect } from "@effect/vitest"
import { changes, ruling, digestB } from "./task-ruling-fixtures.ts"
import { Result, Option } from "effect"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { checkOf } from "./task-review-check-fixtures.ts"

const unsettledOf = (log: ReadonlyArray<ProjectEvent>) =>
  Result.map(checkOf(log), (outcome) =>
    Option.map(outcome.check, (check) => check.unsettled),
  )

describe("the unsettled findings", () => {
  const review = changes({ op: "op-2" }, ["F1", "F2", "F3"])

  it(
    "leaves out a finding a ruling in force settles, and keeps one named " +
      "only in a ruling's text",
    () => {
      const log = [
        ...review,
        ruling({ id: 1, settles: ["op-2:F1"], text: "About op-2:F2." }),
      ]
      expect(unsettledOf(log)).toEqual(
        Result.succeed(Option.some(["op-2:F2", "op-2:F3"])),
      )
    },
  )

  it("keeps a finding settled only by a superseded ruling", () => {
    const log = [
      ...review,
      ruling({ id: 1, settles: ["op-2:F1"] }),
      ruling({ id: 2, supersedes: 1 }),
    ]
    expect(unsettledOf(log)).toEqual(
      Result.succeed(Option.some(["op-2:F1", "op-2:F2", "op-2:F3"])),
    )
  })

  it(
    "matches by qualified id: a ruling settling another review's F1 " +
      "leaves this review's F1 unsettled",
    () => {
      const log = [
        ...changes({ op: "op-1", digest: digestB }, ["F1"]),
        ...changes({ op: "op-2" }, ["F1"]),
        ruling({ id: 1, settles: ["op-1:F1"] }),
      ]
      expect(unsettledOf(log)).toEqual(Result.succeed(Option.some(["op-2:F1"])))
    },
  )
})
