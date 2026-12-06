// Shared events of the shared session record's tests (dogfood-22): one
// `ChangeRecorded` and the `SnapshotKept(KeptAtChange)` that precedes it, the
// two members that raise a log to format 5, and a `SnapshotKept(KeptAtEnd)`
// that stays at 2.
import { Option } from "effect"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { SnapshotKept } from "../../src/domain/events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtChange, KeptAtEnd } from "../../src/domain/kept-points.ts"
import { keptRefName } from "../../src/domain/kept-snapshots.ts"
import { SessionId, Sha256 } from "../../src/domain/session.ts"

/** The session of every fixture here. */
export const changeSession = SessionId.make("s-1")

/** The change's operation. */
export const changeOpId = OpId.make("op-7")

/** The tree before the change. */
export const fromTree = Revision.make("a".repeat(40))

/** The tree the change logged. */
export const toTree = Revision.make("b".repeat(40))

/** The digest of the empty input, as an absent exclude file hashes. */
const emptyDigest = Sha256.make(
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
)

/** The change's ref, or the empty string should the name be refused. */
const changeRef = Option.getOrElse(
  keptRefName(changeSession, new KeptAtChange({ opId: changeOpId })),
  () => "",
)

/** A logged change by the owner: one path of each status. */
export const changeRecorded = new ChangeRecorded({
  sessionId: changeSession,
  opId: changeOpId,
  by: ChangeAuthors.Owner,
  note: "  fixed the failing test by hand  ",
  from: fromTree,
  to: toTree,
  paths: [
    { path: "a.txt", status: PathChangeStatuses.Added },
    { path: "b\tc.txt", status: PathChangeStatuses.Modified },
    { path: "d.txt", status: PathChangeStatuses.Deleted },
    { path: "e", status: PathChangeStatuses.TypeChanged },
    { path: "run.sh", status: PathChangeStatuses.ModeChanged },
  ],
  patchFile: "/state/s-1.op-7.change.patch",
  patchDigest: Sha256.make("c".repeat(64)),
})

/** The change's tree kept on its ref, appended before the change. */
export const keptAtChange = new SnapshotKept({
  sessionId: changeSession,
  point: new KeptAtChange({ opId: changeOpId }),
  tree: toTree,
  ref: changeRef,
  excludeDigest: emptyDigest,
})

/** An attempt's end tree kept: format 2, as before dogfood-22. */
export const keptAtEnd = new SnapshotKept({
  sessionId: changeSession,
  point: new KeptAtEnd({ opId: OpId.make("op-2") }),
  tree: toTree,
  ref: "refs/tarlatan/s-1/op-2/end",
  excludeDigest: emptyDigest,
})
