// Shared step of the restore-rule tests: every check met, with attempt 1's
// start tree kept by ref, and a back-up's target tree kept too.
import { SnapshotKept } from "../../src/domain/events.ts"
import { sessionId, opId, treeA, hash } from "./session-fixtures.ts"
import { KeptAtStart } from "../../src/domain/kept-points.ts"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { good } from "./command-fixtures.ts"
import { Option } from "effect"

/** The start tree of attempt 1, kept by ref. */
const keptStart = new SnapshotKept({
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
