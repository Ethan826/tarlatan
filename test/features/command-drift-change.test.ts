// `tl change`'s rules (dogfood-22 owner ruling 10) and `back-up`'s drift
// rule (owner ruling 8). `change` runs only in `OpenNoAttempt` and a usable
// `AwaitingHandoff` (design finding 1), needs the worktree check and HEAD
// on the base, then a snapshot that passes the raw checks and differs from
// the current tree (`NothingChanged`, judged only once observed).
// `back-up` checks drift only where the current tree is defined and known
// and no back-up is held; `retry` never does.
import { describe, expect, it } from "@effect/vitest"
import { Option, String as Str } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import {
  BackUp,
  BackUpToOpen,
  LogChange,
  Retry,
} from "../../src/domain/session-commands.ts"
import { SnapshotAwaited } from "../../src/features/command-checks.ts"
import { HeadMoved, NothingChanged } from "../../src/features/command-rules.ts"
import {
  backUpDriftTree,
  restoreDriftTree,
} from "../../src/features/command-rules-drift.ts"
import { foldSession } from "../../src/features/session.ts"
import { base, opened, treeA, treeB } from "./session-fixtures.ts"
import { backUpIncomplete, backUpRequested, toOpen } from "./line-requests.ts"
import {
  changesAsked,
  decide,
  drift,
  good,
  implementCrashed,
  implemented,
  implementing,
  interrupted,
  keptOnTreeA,
  observed,
  ok,
  openedKept,
  refusals,
  snapshotRefused,
  wasRejected,
  worktreeFailed,
  wrongState,
} from "./command-fixtures.ts"

const change = new LogChange()

/** Every check met with an observed snapshot of an edit, on treeB. */
const edited = { ...good, attested: false, snapshot: observed(treeB) }

describe("change", () => {
  it("runs in OpenNoAttempt and a usable AwaitingHandoff", () => {
    expect(decide(change, openedKept, edited)).toEqual(ok)
    expect(decide(change, implemented, edited)).toEqual(ok)
    expect(decide(change, changesAsked, edited)).toEqual(ok)
  })

  it(
    "is refused with WrongState alone while an attempt is incomplete or " +
      "interrupted, after an unusable attempt and after a rejection",
    () => {
      const logs = [implementing, interrupted, implementCrashed, wasRejected]
      logs.forEach((log) => {
        expect(refusals(change, log, edited)).toEqual([wrongState(log)])
      })
    },
  )

  it("needs the worktree check and HEAD on the base", () => {
    const moved = Revision.make(Str.repeat(40)("e"))
    expect(
      refusals(change, implemented, { ...edited, worktreeCheckPassed: false }),
    ).toEqual([worktreeFailed])
    expect(
      refusals(change, implemented, { ...edited, head: Option.some(moved) }),
    ).toEqual([new HeadMoved({ base, head: moved })])
  })

  it("needs a snapshot that passed the raw checks", () => {
    const failed = { ...edited, snapshot: observed(treeB, false) }
    expect(refusals(change, implemented, failed)).toEqual([snapshotRefused])
  })

  it(
    "refuses a snapshot equal to the current tree with NothingChanged, " +
      "only once it is observed",
    () => {
      const same = { ...edited, snapshot: observed(treeA) }
      expect(refusals(change, implemented, same)).toEqual([
        new NothingChanged({ tree: treeA }),
      ])
      const awaited = { ...edited, snapshot: new SnapshotAwaited() }
      expect(decide(change, implemented, awaited)).toEqual(ok)
    },
  )

  it("is never refused as drift: the edit is what it logs", () => {
    expect(refusals(change, implemented, edited)).not.toContainEqual(
      drift(treeB),
    )
  })
})

describe("back-up's drift rule", () => {
  const backUpToOpen = new BackUp({ target: toOpen, keepCount: false })
  const withTree = {
    ...good,
    keptTarget: Option.some(keptOnTreeA(new KeptAtOpen())),
  }
  const onEdit = { ...withTree, snapshot: observed(treeB) }

  it(
    "refuses an unlogged edit in OpenNoAttempt and a usable " +
      "AwaitingHandoff with Drift, and a raw-check failure with " +
      "SnapshotRefused",
    () => {
      expect(refusals(backUpToOpen, openedKept, onEdit)).toEqual([drift(treeB)])
      expect(refusals(backUpToOpen, implemented, onEdit)).toEqual([
        drift(treeB),
      ])
      const failed = { ...withTree, snapshot: observed(treeA, false) }
      expect(refusals(backUpToOpen, implemented, failed)).toEqual([
        snapshotRefused,
      ])
    },
  )

  it("runs on the current tree, and while the snapshot is awaited", () => {
    const current = { ...withTree, snapshot: observed(treeA) }
    expect(decide(backUpToOpen, implemented, current)).toEqual(ok)
    const awaited = { ...withTree, snapshot: new SnapshotAwaited() }
    expect(decide(backUpToOpen, implemented, awaited)).toEqual(ok)
  })

  it(
    "runs with the edit after an unusable attempt, from Rejected, with " +
      "the current tree unknown and as a held back-up's rerun",
    () => {
      expect(decide(backUpToOpen, implementCrashed, onEdit)).toEqual(ok)
      expect(decide(backUpToOpen, wasRejected, onEdit)).toEqual(ok)
      expect(decide(backUpToOpen, [opened()], onEdit)).toEqual(ok)
      const held = [
        ...changesAsked,
        backUpRequested(toOpen),
        backUpIncomplete(toOpen),
      ]
      expect(decide(backUpToOpen, held, onEdit)).toEqual(ok)
      expect(backUpDriftTree(foldSession(held).state)).toEqual(Option.none())
    },
  )

  it("names the tree to compare only for back-up, never for retry", () => {
    const state = foldSession(implemented).state
    expect(restoreDriftTree(backUpToOpen, state)).toEqual(Option.some(treeA))
    expect(restoreDriftTree(new Retry(), state)).toEqual(Option.none())
    const ended = foldSession(interrupted).state
    expect(restoreDriftTree(new Retry(), ended)).toEqual(Option.none())
    expect(
      restoreDriftTree(
        new BackUp({ target: new BackUpToOpen(), keepCount: false }),
        foldSession(wasRejected).state,
      ),
    ).toEqual(Option.none())
  })
})
