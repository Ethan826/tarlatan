// The drift rule (dogfood-22 owner rulings 5 and 6): with an observed
// snapshot that differs from the session's current tree, `implement`,
// `review`, `correct`, re-review and `close --finished` are refused with
// `Drift`, last among the reasons, the last three also with `TreeChanged`;
// on the current tree each passes; an awaited snapshot is never judged;
// and a drift lists the first 50 paths in order with the count beyond.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import {
  type PathChange,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import {
  CloseKinds,
  Correct,
  Implement,
  Review,
  SessionClose,
  type SessionCommand,
} from "../../src/domain/session.ts"
import {
  SnapshotAwaited,
  type CommandChecks,
} from "../../src/features/command-checks.ts"
import { Drift, TreeChanged } from "../../src/features/command-rules.ts"
import { driftNext } from "../../src/features/command-refusals-drift.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import {
  changesAsked,
  codex,
  decide,
  drift,
  good,
  implemented,
  observed,
  ok,
  openedKept,
  refusals,
  reviewClean,
} from "./command-fixtures.ts"
import { oneOverruled } from "./command-rulings-fixtures.ts"
import { treeA, treeB } from "./session-fixtures.ts"

/** One command in a state where it would run, with its checks. */
interface Case {
  readonly name: string
  readonly command: SessionCommand
  readonly log: ReadonlyArray<ProjectEvent>
  readonly checks: CommandChecks
  readonly comparesReviewed: boolean
}

const cases: ReadonlyArray<Case> = [
  {
    name: "implement",
    command: new Implement(),
    log: openedKept,
    checks: good,
    comparesReviewed: false,
  },
  {
    name: "review",
    command: new Review(),
    log: implemented,
    checks: codex,
    comparesReviewed: false,
  },
  {
    name: "correct",
    command: new Correct(),
    log: changesAsked,
    checks: good,
    comparesReviewed: true,
  },
  {
    name: "re-review",
    command: new Review(),
    log: oneOverruled,
    checks: codex,
    comparesReviewed: true,
  },
  {
    name: "close --finished",
    command: new SessionClose({ how: CloseKinds.Finished }),
    log: reviewClean,
    checks: good,
    comparesReviewed: true,
  },
]

/** A tracked edit's path. */
const edited: ReadonlyArray<PathChange> = [
  { path: "src/a.ts", status: PathChangeStatuses.Modified },
]

/** The `TreeChanged` of a snapshot on treeB against the reviewed treeA. */
const changedFromReview = new TreeChanged({
  reviewed: Option.some(treeA),
  current: treeB,
})

describe("drift per command", () => {
  Arr.forEach(cases, (testCase) => {
    it(`refuses ${testCase.name} with Drift, last, on an unlogged edit`, () => {
      const checks = {
        ...testCase.checks,
        snapshot: observed(treeB, true, edited),
      }
      expect(refusals(testCase.command, testCase.log, checks)).toEqual([
        ...(testCase.comparesReviewed ? [changedFromReview] : []),
        drift(treeB, edited),
      ])
    })

    it(`allows ${testCase.name} on the current tree`, () => {
      const checks = { ...testCase.checks, snapshot: observed(treeA) }
      expect(decide(testCase.command, testCase.log, checks)).toEqual(ok)
    })

    it(`judges no snapshot of ${testCase.name} while it is awaited`, () => {
      const checks = { ...testCase.checks, snapshot: new SnapshotAwaited() }
      expect(decide(testCase.command, testCase.log, checks)).toEqual(ok)
    })

    it(`leaves ${testCase.name}'s raw-check failure to SnapshotRefused`, () => {
      const checks = { ...testCase.checks, snapshot: observed(treeB, false) }
      expect(refusals(testCase.command, testCase.log, checks)).toMatchObject([
        { _tag: "SnapshotRefused" },
      ])
    })
  })
})

describe("a drift's paths", () => {
  /** Path k, modified. */
  const pathOf = (k: number): PathChange => ({
    path: `file-${String(k).padStart(2, "0")}.txt`,
    status: PathChangeStatuses.Modified,
  })
  const many = Arr.makeBy(53, pathOf)

  it("lists the first 50 in git's order and counts the 3 beyond", () => {
    const checks = { ...codex, snapshot: observed(treeB, true, many) }
    expect(refusals(new Review(), implemented, checks)).toEqual([
      new Drift({
        current: treeA,
        found: treeB,
        paths: Arr.take(many, 50),
        pathsBeyond: 3,
        next: driftNext,
      }),
    ])
  })

  it("lists every path and none beyond at exactly 50", () => {
    const fifty = Arr.take(many, 50)
    const checks = { ...codex, snapshot: observed(treeB, true, fifty) }
    expect(refusals(new Review(), implemented, checks)).toEqual([
      drift(treeB, fifty),
    ])
  })

  it("names both remedies", () => {
    expect(driftNext).toContain("tl change --by owner|coordinator --note")
    expect(driftNext).toContain("put the edit back by hand")
  })
})
