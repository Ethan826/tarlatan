// The kept trees the current tree resolves against (F4 of review
// mxbvqw33-4dt0dy): only the open session's latest open and each attempt's
// latest end are held, so a long run of hand edits, each a
// `SnapshotKept(KeptAtChange)`, leaves them as they were instead of growing
// a history the fold copies at every event.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, HashMap, Option } from "effect"
import { SnapshotKept } from "../../src/domain/events.ts"
import { KeptAtOpen, KeptRefSegments } from "../../src/domain/kept-points.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  keptStep,
  type KeptTrees,
  noKeptTrees,
} from "../../src/features/session-current-tree.ts"
import { changeTree, keptAtChange } from "./line-changes.ts"
import { keptAtEnd } from "./line-kept-trees.ts"
import { endTree, keptAtOpen, keptRef, openTree } from "./line-requests.ts"
import { hash, sessionId, treeA } from "./session-fixtures.ts"

/** The kept trees of the fixtures' session after `events`. */
const keptAfter = (events: ReadonlyArray<ProjectEvent>): KeptTrees =>
  Arr.reduce(events, noKeptTrees(), (kept, event) =>
    keptStep(sessionId, kept, event),
  )

/** The held trees as plain values: the open's and each end's by opId. */
const heldOf = (kept: KeptTrees) => ({
  open: kept.open,
  ends: Object.fromEntries(HashMap.toEntries(kept.ends)),
})

/** Another session's `SnapshotKept(KeptAtOpen)`, on `treeA`. */
const othersOpen = new SnapshotKept({
  sessionId: SessionId.make("s-2"),
  point: new KeptAtOpen(),
  tree: treeA,
  ref: keptRef(KeptRefSegments.Open),
  excludeDigest: hash,
})

/** A thousand change snapshots of the session, each on its own tree. */
const changes = Arr.makeBy(1_000, (k) => keptAtChange(k, changeTree(k)))

describe("the kept trees the current tree resolves against", () => {
  it("holds no change snapshot, however many are kept", () => {
    expect(heldOf(keptAfter(changes))).toEqual(heldOf(noKeptTrees()))
  })

  it("holds the latest open and each end, and no other session's", () => {
    const later = keptAtEnd(1, treeA)
    const log = [keptAtOpen, keptAtEnd(1), ...changes, later, othersOpen]
    expect(heldOf(keptAfter(log))).toEqual({
      open: Option.some(openTree),
      ends: { "op-1": treeA },
    })
    expect(treeA).not.toBe(endTree(1))
  })
})
