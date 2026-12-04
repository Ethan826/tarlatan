// `back-up`'s rules (v0.2.0 design, "Back-up"; dogfood-8c owner rulings 4
// to 7). Allowed in each open state with no incomplete attempt, to the
// open and to each usable finished attempt on the current line, attested,
// with the worktree check passing and the target's tree kept. A
// superseded, withdrawn, unusable or unknown attempt is refused with
// `NotABackUpTarget` alone; the state, the worktree check and the kept tree
// each refuse alone, since each rule is judged only once the one before it
// passes. While a back-up is held, only a rerun with the same target and
// `keepCount` runs, even when the worktree check cannot. The kept tree a
// target restores is a review's start, another attempt's end or the
// session's open, of the open session only.
import { describe, it, expect } from "@effect/vitest"
import { foldSession } from "../../src/features/session.ts"
import { opened } from "./session-fixtures.ts"
import {
  OpenNoAttempt,
  AwaitingHandoff,
  Rejected,
} from "../../src/domain/session-state.ts"
import {
  decide,
  ok,
  changesAsked,
  wasRejected,
  implementCrashed,
  refusals,
  interrupted,
  wrongState,
  implementing,
  corrected,
  implemented,
  good,
  lockNotHeld,
} from "./command-fixtures.ts"
import {
  toOpen,
  toAttempt,
  backUp,
  retried,
  backUpRequested,
  backUpIncomplete,
} from "./line-requests.ts"
import { keptAtEnd } from "./line-kept-trees.ts"
import { Array as Arr, Option, Schema } from "effect"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { type BackUpTarget } from "../../src/domain/session-commands.ts"
import {
  NotABackUpTarget,
  WorktreeCheckFailed,
  NotAttested,
  NoKeptTree,
  RestoreHeld,
} from "../../src/features/command-rules.ts"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { backUpTo, sessionIn } from "./command-back-up-fixtures.ts"

/** Every check met, with the target's tree kept. */
const withTree: CommandChecks = {
  ...good,
  keptTarget: Option.some(keptAtEnd(1)),
}

describe("back-up's rules", () => {
  it(
    "is allowed in OpenNoAttempt, AwaitingHandoff and Rejected, to the " +
      "open and to each target on the line",
    () => {
      expect(foldSession([opened()]).state).toBeInstanceOf(OpenNoAttempt)
      expect(decide(backUpTo(toOpen), [opened()], withTree)).toEqual(ok)
      expect(foldSession(changesAsked).state).toBeInstanceOf(AwaitingHandoff)
      Arr.forEach([toOpen, toAttempt(1), toAttempt(2)], (target) => {
        expect(decide(backUpTo(target), changesAsked, withTree)).toEqual(ok)
        expect(decide(backUpTo(target, true), changesAsked, withTree)).toEqual(
          ok,
        )
      })
      expect(foldSession(wasRejected).state).toBeInstanceOf(Rejected)
      expect(decide(backUpTo(toAttempt(1)), wasRejected, withTree)).toEqual(ok)
      expect(decide(backUpTo(toOpen), wasRejected, withTree)).toEqual(ok)
    },
  )

  it(
    "is allowed from an unusable position to the open, which is still a " +
      "target",
    () => {
      expect(decide(backUpTo(toOpen), implementCrashed, withTree)).toEqual(ok)
    },
  )

  it(
    "is refused in Interrupted and AttemptIncomplete with WrongState " +
      "alone",
    () => {
      expect(
        refusals(backUpTo(toOpen), interrupted, {
          ...withTree,
          worktreeCheckPassed: false,
        }),
      ).toEqual([wrongState(interrupted)])
      expect(refusals(backUpTo(toOpen), implementing, withTree)).toEqual([
        wrongState(implementing),
      ])
      expect(
        refusals(backUpTo(toOpen), interrupted, {
          ...withTree,
          attested: false,
        }),
      ).toEqual([wrongState(interrupted)])
    },
  )

  it(
    "refuses a superseded, a withdrawn, an unusable and an unknown " +
      "attempt with NotABackUpTarget alone",
    () => {
      const pastReview = [...changesAsked, ...backUp(toAttempt(1))]
      expect(sessionIn(pastReview).backUpTargets).toEqual([
        toOpen,
        toAttempt(1),
      ])
      const withdrawn = [...interrupted, ...retried(1)]
      const cases: ReadonlyArray<
        readonly [ReadonlyArray<ProjectEvent>, BackUpTarget]
      > = [
        [pastReview, toAttempt(2)],
        [withdrawn, toAttempt(1)],
        [implementCrashed, toAttempt(1)],
        [corrected, toAttempt(9)],
      ]
      Arr.forEach(cases, ([log, target]) => {
        const failing = {
          ...withTree,
          worktreeCheckPassed: false,
          keptTarget: Option.none(),
        }
        expect(refusals(backUpTo(target), log, failing)).toEqual([
          new NotABackUpTarget({ target }),
        ])
      })
    },
  )

  it(
    "is refused with a failing worktree check, without --attest, and " +
      "with no kept tree, each alone",
    () => {
      expect(
        refusals(backUpTo(toAttempt(1)), implemented, {
          ...withTree,
          worktreeCheckPassed: false,
        }),
      ).toEqual([new WorktreeCheckFailed()])
      expect(
        refusals(backUpTo(toAttempt(1)), implemented, {
          ...withTree,
          attested: false,
        }),
      ).toEqual([new NotAttested()])
      expect(refusals(backUpTo(toAttempt(1)), implemented, good)).toEqual([
        new NoKeptTree({ target: toAttempt(1) }),
      ])
      expect(refusals(backUpTo(toOpen), implemented, good)).toEqual([
        new NoKeptTree({ target: toOpen }),
      ])
    },
  )
})

describe("a held back-up's rerun", () => {
  const held = [
    ...changesAsked,
    backUpRequested(toAttempt(1)),
    backUpIncomplete(toAttempt(1)),
  ]
  const holding = new RestoreHeld({ request: backUpRequested(toAttempt(1)) })

  it("runs with the same target and keepCount", () => {
    expect(decide(backUpTo(toAttempt(1)), held, withTree)).toEqual(ok)
  })

  it(
    "is refused with RestoreHeld alone for another target or keepCount, " +
      "even when the worktree check cannot run",
    () => {
      const failing = {
        ...withTree,
        worktreeCheckPassed: false,
        keptTarget: Option.none(),
      }
      expect(refusals(backUpTo(toAttempt(2)), held, failing)).toEqual([holding])
      expect(refusals(backUpTo(toOpen), held, failing)).toEqual([holding])
      expect(refusals(backUpTo(toAttempt(1), true), held, failing)).toEqual([
        holding,
      ])
    },
  )

  it(
    "is refused with RestoreHeld alone for another target, even " +
      "unattested (owner finding R2)",
    () => {
      const unattested = {
        ...withTree,
        worktreeCheckPassed: false,
        keptTarget: Option.none(),
        attested: false,
      }
      expect(refusals(backUpTo(toAttempt(2)), held, unattested)).toEqual([
        holding,
      ])
      expect(refusals(backUpTo(toAttempt(1), true), held, unattested)).toEqual([
        holding,
      ])
    },
  )

  it(
    "is refused with LockNotHeld alone without the lock, before the hold " +
      "is judged (owner finding F6)",
    () => {
      const unlocked = { ...withTree, lockHeld: false }
      expect(refusals(backUpTo(toAttempt(2)), held, unlocked)).toEqual([
        lockNotHeld,
      ])
      expect(refusals(backUpTo(toAttempt(1)), held, unlocked)).toEqual([
        lockNotHeld,
      ])
    },
  )

  it("is refused with RestoreHeld while a retry is held", () => {
    const retryHeld = [...interrupted, ...Arr.take(retried(1), 1)]
    expect(
      Arr.filter(
        refusals(backUpTo(toOpen), retryHeld, withTree),
        Schema.is(RestoreHeld),
      ),
    ).toHaveLength(1)
  })
})
