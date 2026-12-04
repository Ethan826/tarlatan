import { SnapshotKept } from "../../src/domain/events.ts"
import { sessionId, opId, treeA, hash } from "./session-fixtures.ts"
import { KeptAtStart } from "../../src/domain/kept-snapshots.ts"
import { type CommandChecks } from "../../src/features/command-rules.ts"
import { good } from "./command-fixtures.ts"
import { Option } from "effect"

/** The start tree of attempt 1, kept by ref. */
export const keptStart = new SnapshotKept({
  sessionId,
  point: new KeptAtStart({ opId: opId(1) }),
  tree: treeA,
  ref: "refs/tarlatan/s-1/op-1/start",
  excludeDigest: hash,
})

/**
 * Every check met, with attempt 1's start tree kept, and a back-up's target
 * tree kept too.
 */
export const withKept: CommandChecks = {
  ...good,
  keptStart: Option.some(keptStart),
  keptTarget: Option.some(keptStart),
}
