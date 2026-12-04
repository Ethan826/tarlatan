// Finding ids per review, superseding the ruling an overrule added, and a moved
// HEAD: each re-review's findings are overruled on their own, and a moved HEAD
// does not refuse `ruling add` or `overrule`.
import { describe, it, expect } from "@effect/vitest"
import {
  decide,
  ok,
  refusals,
  wrongState,
  implemented,
  good,
} from "./command-fixtures.ts"
import { overruled, ruled, recorded } from "./rulings-fixtures.ts"
import { Option, String as Str } from "effect"
import { FindingOverruledAlready } from "../../src/features/command-rules.ts"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { type SessionCommand } from "../../src/domain/session.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Revision } from "../../src/domain/ids.ts"
import { approved, intended, finished } from "./session-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import {
  addRuling,
  bothOverruled,
  closeFinished,
  oneOverruled,
  overrule,
  twoFindings,
} from "./command-rulings-fixtures.ts"

/** A HEAD that is not the fixtures' session base. */
const movedHead = Revision.make(Str.repeat(40)("e"))

/**
 * Review A (op-2) with F1 and F2 overruled, then a re-review B (op-3) reporting
 * F1 again.
 */
const reReviewed: ReadonlyArray<ProjectEvent> = [
  ...bothOverruled,
  approved(2, Roles.Reviewer),
  intended(3, Roles.Reviewer),
  finished(3, new ChangesRequested()),
  recorded(3, ["F1"]),
]

describe("finding ids per review", () => {
  it(
    "allows overruling F1 of the re-review after F1 of the earlier " +
      "review was overruled",
    () => {
      expect(decide(overrule("F1"), reReviewed)).toEqual(ok)
    },
  )

  it("refuses close --finished until the re-review's F1 is overruled", () => {
    expect(refusals(closeFinished, reReviewed)).toEqual([
      wrongState(reReviewed),
    ])
    expect(
      decide(closeFinished, [...reReviewed, ...overruled(3, "F1", 3)]),
    ).toEqual(ok)
  })
})

describe("superseding the ruling an overrule added", () => {
  const superseded = [...bothOverruled, ruled(3, Option.some(1))]

  it("leaves the finding overruled: close stays allowed", () => {
    expect(decide(closeFinished, superseded)).toEqual(ok)
  })

  it("and overruling it again is still refused", () => {
    const supersededOne = [...oneOverruled, ruled(2, Option.some(1))]
    expect(refusals(overrule("F1"), supersededOne)).toEqual([
      new FindingOverruledAlready({ findingId: "F1" }),
    ])
  })
})

describe("a moved HEAD", () => {
  const withMovedHead = (checks: CommandChecks): CommandChecks => ({
    ...checks,
    head: Option.some(movedHead),
  })
  const cases: ReadonlyArray<
    readonly [string, SessionCommand, ReadonlyArray<ProjectEvent>]
  > = [
    ["ruling add", addRuling(), implemented],
    [
      "ruling add --supersedes",
      addRuling(Option.some(1)),
      [...implemented, ruled(1)],
    ],
    ["overrule", overrule("F1"), twoFindings],
  ]

  it.each(cases)("does not refuse %s", (_name, command, log) => {
    expect(decide(command, log, withMovedHead(good))).toEqual(ok)
  })
})
