// The tree a back-up restores and the targets it offers: a kept tree per
// attempt, none for an attempt the session did not launch, and the open's own;
// and the rules that judge a back-up from the log alone: hold, state, target.
import { describe, it, expect } from "@effect/vitest"
import { SessionId, CloseKinds } from "../../src/domain/session.ts"
import { BackUp, type BackUpTarget } from "../../src/domain/session-commands.ts"
import {
  keptAtStart,
  keptAtOpen,
  toAttempt,
  toOpen,
  backUpRequested,
  backUpIncomplete,
} from "./line-requests.ts"
import { keptAtEnd } from "./line-kept-trees.ts"
import { treeA, opened, opId } from "./session-fixtures.ts"
import { SnapshotKept, SessionClosed } from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import {
  KeptAtOpen,
  KeptAtStart,
  KeptAtEnd,
} from "../../src/domain/kept-points.ts"
import { Option, Array as Arr, Predicate, Schema } from "effect"
import {
  changesAsked,
  implemented,
  good,
  interrupted,
  wrongState,
  corrected,
} from "./command-fixtures.ts"
import {
  backUpPoint,
  backUpKept,
  targetsWithoutKeptTree,
} from "../../src/features/kept-trees.ts"
import { attemptsWithoutEndTree } from "../../src/features/kept-refs.ts"
import {
  NotABackUpTarget,
  RestoreHeld,
  NotAttested,
} from "../../src/features/command-rules.ts"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { logRefusals } from "../../src/features/command-rules-restore.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUpTo, lineIn, sessionIn } from "./command-back-up-fixtures.ts"

/** The snapshot a back-up to `target` restores after `log`, from `kept`. */
const keptIn = (
  log: ReadonlyArray<ProjectEvent>,
  target: BackUpTarget,
  kept: ReadonlyArray<SnapshotKept>,
) => backUpKept(sessionIn(log), lineIn(log), target, kept)

describe("the tree a back-up restores", () => {
  const otherSession = SessionId.make("s-0")
  const reviewStart = keptAtStart(2, treeA)
  /**
   * The shared review's events without the trees they keep (dogfood-22
   * correction finding 5), so this test controls every kept tree: the
   * fixture's own `KeptAtOpen` would otherwise give the open a tree.
   */
  const changesAskedUnkept = Arr.filter(
    changesAsked,
    Predicate.not(Schema.is(SnapshotKept)),
  )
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
    ...changesAskedUnkept,
    keptAtEnd(1),
    reviewStart,
    keptAtEnd(2, treeA),
  ]
  const kept = Arr.filter(log, Schema.is(SnapshotKept))

  it(
    "is a review's start, an implementation's end and the open session's " +
      "open",
    () => {
      const session = sessionIn(log)
      expect(backUpPoint(session, toAttempt(2))).toEqual(
        Option.some(new KeptAtStart({ opId: opId(2) })),
      )
      expect(backUpPoint(session, toAttempt(1))).toEqual(
        Option.some(new KeptAtEnd({ opId: opId(1) })),
      )
      expect(backUpPoint(session, toOpen)).toEqual(
        Option.some(new KeptAtOpen()),
      )
      expect(keptIn(log, toAttempt(2), kept)).toEqual(Option.some(reviewStart))
      // The implementation is the parent of the line's last attempt, the
      // review, so a back-up to it restores the review's start (dogfood-25
      // owner ruling 4); its own end is restored where it is the last.
      expect(keptIn(log, toAttempt(1), kept)).toEqual(Option.some(reviewStart))
      const ownEnd = keptIn(implemented, toAttempt(1), [keptAtEnd(1)])
      expect(ownEnd).toEqual(Option.some(keptAtEnd(1)))
    },
  )

  it("is none for the open when only another session kept one", () => {
    expect(keptIn(log, toOpen, kept)).toEqual(Option.none())
    const ownOpen = keptIn(log, toOpen, [...kept, keptAtOpen])
    expect(ownOpen).toEqual(Option.some(keptAtOpen))
  })

  it("is listed as a target even when its tree was not kept", () => {
    expect(sessionIn(implemented).backUpTargets).toEqual([toOpen, toAttempt(1)])
    expect(keptIn(implemented, toAttempt(1), [])).toEqual(Option.none())
  })

  it("is no point for an attempt the session did not launch", () => {
    expect(backUpPoint(sessionIn(log), toAttempt(9))).toEqual(Option.none())
  })

  it(
    "is named when not kept by the targets status lists, apart from the " +
      "attempts with no kept end (owner finding F2)",
    () => {
      const session = sessionIn(log)
      const unkept = (trees: ReadonlyArray<SnapshotKept>) =>
        targetsWithoutKeptTree(session, lineIn(log), trees)
      const startOnly = Arr.dropRight(kept, 1)
      expect(attemptsWithoutEndTree(session, startOnly)).toEqual([opId(2)])
      expect(unkept(startOnly)).toEqual([toOpen])
      expect(unkept([...startOnly, keptAtOpen])).toEqual([])
      const endsOnly = unkept([keptAtEnd(1), keptAtEnd(2, treeA)])
      expect(endsOnly).toEqual([toOpen, toAttempt(2)])
    },
  )
})

describe("back-up's rules from the log alone (owner finding F1)", () => {
  /** The reasons `backUp` is refused for from `log` alone, with `checks`. */
  const fromLog = (
    backUp: BackUp,
    log: ReadonlyArray<ProjectEvent>,
    checks: CommandChecks,
  ) => logRefusals(backUp, foldSession(log).state, checks)

  it(
    "are the hold, the state and the target, the first that refuses, " +
      "whatever the checks",
    () => {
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
    },
  )

  it(
    "judge --attest once the hold, the state and the target pass, before " +
      "the worktree check (correction F1)",
    () => {
      const unattested = {
        ...good,
        worktreeCheckPassed: false,
        attested: false,
      }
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
    },
  )

  it(
    "refuse nothing once they pass, leaving the worktree check and the " +
      "kept tree to the rules",
    () => {
      expect(fromLog(backUpTo(toAttempt(1)), implemented, good)).toEqual([])
    },
  )
})
