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
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Schema } from "effect"
import {
  type ProjectEvent,
  SessionClosed,
  SnapshotKept,
} from "../../src/domain/events.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
} from "../../src/domain/kept-snapshots.ts"
import {
  BackUp,
  type BackUpTarget,
  CloseKinds,
  SessionId,
} from "../../src/domain/session.ts"
import {
  AwaitingHandoff,
  OpenNoAttempt,
  Rejected,
} from "../../src/domain/session-state.ts"
import {
  type CommandChecks,
  logRefusals,
  NoKeptTree,
  NotABackUpTarget,
  NotAttested,
  RestoreHeld,
  WorktreeCheckFailed,
} from "../../src/features/command-rules.ts"
import { attemptsWithoutEndTree } from "../../src/features/kept-refs.ts"
import {
  backUpKept,
  backUpPoint,
  targetsWithoutKeptTree,
} from "../../src/features/kept-trees.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  changesAsked,
  corrected,
  decide,
  good,
  implementCrashed,
  implemented,
  implementing,
  interrupted,
  lockNotHeld,
  ok,
  refusals,
  wasRejected,
  wrongState,
} from "./command-fixtures.ts"
import {
  backUp,
  backUpIncomplete,
  backUpRequested,
  keptAtEnd,
  keptAtOpen,
  keptAtStart,
  retried,
  toAttempt,
  toOpen,
} from "./line-fixtures.ts"
import { opened, opId, treeA } from "./session-fixtures.ts"

/** Every check met, with the target's tree kept. */
const withTree: CommandChecks = {
  ...good,
  keptTarget: Option.some(keptAtEnd(1)),
}

/** `back-up` to `target`, refunding unless `keepCount`. */
const backUpTo = (target: BackUpTarget, keepCount = false) =>
  new BackUp({ target, keepCount })

/** The open session's facts in `log`; the test fails when none is open. */
const sessionIn = (log: ReadonlyArray<ProjectEvent>) =>
  Option.getOrElse(openSessionOf(foldSession(log).state), () =>
    expect.unreachable("no session open"),
  )

describe("back-up's rules", () => {
  it("is allowed in OpenNoAttempt, AwaitingHandoff and Rejected, to the open and to each target on the line", () => {
    expect(foldSession([opened()]).state).toBeInstanceOf(OpenNoAttempt)
    expect(decide(backUpTo(toOpen), [opened()], withTree)).toEqual(ok)
    expect(foldSession(changesAsked).state).toBeInstanceOf(AwaitingHandoff)
    Arr.forEach([toOpen, toAttempt(1), toAttempt(2)], (target) => {
      expect(decide(backUpTo(target), changesAsked, withTree)).toEqual(ok)
      expect(decide(backUpTo(target, true), changesAsked, withTree)).toEqual(ok)
    })
    expect(foldSession(wasRejected).state).toBeInstanceOf(Rejected)
    expect(decide(backUpTo(toAttempt(1)), wasRejected, withTree)).toEqual(ok)
    expect(decide(backUpTo(toOpen), wasRejected, withTree)).toEqual(ok)
  })

  it("is allowed from an unusable position to the open, which is still a target", () => {
    expect(decide(backUpTo(toOpen), implementCrashed, withTree)).toEqual(ok)
  })

  it("is refused in Interrupted and AttemptIncomplete with WrongState alone", () => {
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
      refusals(backUpTo(toOpen), interrupted, { ...withTree, attested: false }),
    ).toEqual([wrongState(interrupted)])
  })

  it("refuses a superseded, a withdrawn, an unusable and an unknown attempt with NotABackUpTarget alone", () => {
    const pastReview = [...changesAsked, ...backUp(toAttempt(1))]
    expect(sessionIn(pastReview).backUpTargets).toEqual([toOpen, toAttempt(1)])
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
  })

  it("is refused with a failing worktree check, without --attest, and with no kept tree, each alone", () => {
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
  })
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

  it("is refused with RestoreHeld alone for another target or keepCount, even when the worktree check cannot run", () => {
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
  })

  it("is refused with RestoreHeld alone for another target, even unattested (owner finding R2)", () => {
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
  })

  it("is refused with LockNotHeld alone without the lock, before the hold is judged (owner finding F6)", () => {
    const unlocked = { ...withTree, lockHeld: false }
    expect(refusals(backUpTo(toAttempt(2)), held, unlocked)).toEqual([
      lockNotHeld,
    ])
    expect(refusals(backUpTo(toAttempt(1)), held, unlocked)).toEqual([
      lockNotHeld,
    ])
  })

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

describe("the tree a back-up restores", () => {
  const otherSession = SessionId.make("s-0")
  const reviewStart = keptAtStart(2, treeA)
  const log = [
    opened(otherSession),
    new SnapshotKept({
      sessionId: otherSession,
      point: new KeptAtOpen(),
      tree: keptAtOpen.tree,
      ref: "refs/tarlatan/s-0/open",
      excludeDigest: keptAtOpen.excludeDigest,
    }),
    new SessionClosed({
      sessionId: otherSession,
      how: CloseKinds.Abandoned,
      note: "",
      attests: Option.none(),
    }),
    ...changesAsked,
    keptAtEnd(1),
    reviewStart,
    keptAtEnd(2, treeA),
  ]
  const kept = Arr.filter(log, Schema.is(SnapshotKept))

  it("is a review's start, an implementation's end and the open session's open", () => {
    const session = sessionIn(log)
    expect(backUpPoint(session, toAttempt(2))).toEqual(
      Option.some(new KeptAtStart({ opId: opId(2) })),
    )
    expect(backUpPoint(session, toAttempt(1))).toEqual(
      Option.some(new KeptAtEnd({ opId: opId(1) })),
    )
    expect(backUpPoint(session, toOpen)).toEqual(Option.some(new KeptAtOpen()))
    expect(backUpKept(session, toAttempt(2), kept)).toEqual(
      Option.some(reviewStart),
    )
    expect(backUpKept(session, toAttempt(1), kept)).toEqual(
      Option.some(keptAtEnd(1)),
    )
  })

  it("is none for the open when only another session kept one", () => {
    expect(backUpKept(sessionIn(log), toOpen, kept)).toEqual(Option.none())
    expect(backUpKept(sessionIn(log), toOpen, [...kept, keptAtOpen])).toEqual(
      Option.some(keptAtOpen),
    )
  })

  it("is listed as a target even when its tree was not kept", () => {
    expect(sessionIn(implemented).backUpTargets).toEqual([toOpen, toAttempt(1)])
    expect(backUpKept(sessionIn(implemented), toAttempt(1), [])).toEqual(
      Option.none(),
    )
  })

  it("is no point for an attempt the session did not launch", () => {
    expect(backUpPoint(sessionIn(log), toAttempt(9))).toEqual(Option.none())
  })

  it("is named when not kept by the targets status lists, apart from the attempts with no kept end (owner finding F2)", () => {
    const session = sessionIn(log)
    const startOnly = Arr.dropRight(kept, 1)
    expect(attemptsWithoutEndTree(session, startOnly)).toEqual([opId(2)])
    expect(targetsWithoutKeptTree(session, startOnly)).toEqual([toOpen])
    expect(targetsWithoutKeptTree(session, [...startOnly, keptAtOpen])).toEqual(
      [],
    )
    expect(
      targetsWithoutKeptTree(session, [keptAtEnd(1), keptAtEnd(2, treeA)]),
    ).toEqual([toOpen, toAttempt(2)])
  })
})

describe("back-up's rules from the log alone (owner finding F1)", () => {
  /** The reasons `backUp` is refused for from `log` alone, with `checks`. */
  const fromLog = (
    backUp: BackUp,
    log: ReadonlyArray<ProjectEvent>,
    checks: CommandChecks,
  ) => logRefusals(backUp, foldSession(log).state, checks)

  it("are the hold, the state and the target, the first that refuses, whatever the checks", () => {
    const unrun = { ...good, worktreeCheckPassed: false, attested: false }
    expect(fromLog(backUpTo(toOpen), interrupted, unrun)).toEqual([
      wrongState(interrupted),
    ])
    expect(fromLog(backUpTo(toAttempt(9)), corrected, unrun)).toEqual([
      new NotABackUpTarget({ target: toAttempt(9) }),
    ])
    const held = [
      ...changesAsked,
      backUpRequested(toAttempt(1)),
      backUpIncomplete(toAttempt(1)),
    ]
    expect(fromLog(backUpTo(toOpen), held, unrun)).toEqual([
      new RestoreHeld({ request: backUpRequested(toAttempt(1)) }),
    ])
  })

  it("judge --attest once the hold, the state and the target pass, before the worktree check (correction F1)", () => {
    const unattested = { ...good, worktreeCheckPassed: false, attested: false }
    expect(fromLog(backUpTo(toAttempt(1)), implemented, unattested)).toEqual([
      new NotAttested(),
    ])
    const held = [
      ...implemented,
      backUpRequested(toAttempt(1)),
      backUpIncomplete(toAttempt(1)),
    ]
    expect(fromLog(backUpTo(toAttempt(1)), held, unattested)).toEqual([
      new NotAttested(),
    ])
  })

  it("refuse nothing once they pass, leaving the worktree check and the kept tree to the rules", () => {
    expect(fromLog(backUpTo(toAttempt(1)), implemented, good)).toEqual([])
  })
})
