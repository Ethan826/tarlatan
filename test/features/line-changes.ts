// Shared events of the current-tree tests (dogfood-22 owner ruling 4): a
// logged change of the fixtures' session, its kept tree, and the trees no
// other fixture uses, so every tree a test compares is distinct.
import { String as Str } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { SnapshotKept } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtChange, KeptRefSegments } from "../../src/domain/kept-points.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { hash, sessionId } from "./session-fixtures.ts"
import { keptRef } from "./line-requests.ts"

/** The width of a revision in hexadecimal digits. */
const revisionDigits = 40

/** A tree of `k` padded with `pad`: distinct for each pad and `k`. */
const padded = (pad: string, k: number) =>
  Revision.make(Str.padStart(revisionDigits, pad)(String(k)))

/** The tree change k logs: k padded with `f`. */
export const changeTree = (k: number) => padded("f", k)

/**
 * The end a review of attempt n keeps when the work tree changed while it
 * ran: n padded with `d`, unlike the tree it was handed.
 */
export const movedEndTree = (n: number) => padded("d", n)

/** A tree no kept point holds, for a hand-built request: `7`s. */
export const strayTree = padded("7", 7)

/** The operation of change k: `op-c<k>`. */
export const changeOpId = (k: number) => OpId.make(`op-c${String(k)}`)

/** The `SnapshotKept(KeptAtChange)` of change k, on `tree`. */
export const keptAtChange = (k: number, tree: Revision) =>
  new SnapshotKept({
    sessionId,
    point: new KeptAtChange({ opId: changeOpId(k) }),
    tree,
    ref: keptRef(`${changeOpId(k)}/${KeptRefSegments.Change}`),
    excludeDigest: hash,
  })

/** Change k from `from` to `to`, logged by the owner. */
export const changeRecorded = (k: number, from: Revision, to: Revision) =>
  new ChangeRecorded({
    sessionId,
    opId: changeOpId(k),
    by: ChangeAuthors.Owner,
    note: "a hand edit",
    from,
    to,
    paths: [],
    patchFile: `/state/s-1.${changeOpId(k)}.change.patch`,
    patchDigest: hash,
  })

/** The one append of `tl change`: the tree kept, then the change. */
export const loggedChange = (
  k: number,
  from: Revision,
  to: Revision,
): ReadonlyArray<ProjectEvent> => [
  keptAtChange(k, to),
  changeRecorded(k, from, to),
]
