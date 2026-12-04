// Shared values of the kept-ref tests: trees, commits, the kept points of a
// session and another's, and listed refs.
import { Revision } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import { type KeptPoint } from "../../src/domain/kept-points.ts"
import { ListedRef } from "../../src/domain/kept-ref-reading.ts"
import { SnapshotKept } from "../../src/domain/events.ts"
import { hash } from "./session-fixtures.ts"
import { Option } from "effect"

export const tree = Revision.make("c".repeat(40))

export const commit = Revision.make("d".repeat(40))

export const otherSession = SessionId.make("s-2")

/** The `SnapshotKept` of `point` in session `id`, on `ref`. */
export const kept = (id: SessionId, point: KeptPoint, ref: string) =>
  new SnapshotKept({ sessionId: id, point, tree, ref, excludeDigest: hash })

/** A listed ref named `ref`. */
export const listed = (ref: string) =>
  new ListedRef({ ref, object: commit, tree: Option.some(tree) })
