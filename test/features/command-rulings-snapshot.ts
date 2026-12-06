// Shared step of the ruling-rule tests: a command's checks with a snapshot of a
// given tree that passed the raw checks.
import {
  type CommandChecks,
  SnapshotObserved,
} from "../../src/features/command-checks.ts"
import { Revision } from "../../src/domain/ids.ts"

/** The checks with a snapshot of `tree`, which passed the raw checks. */
export const snapshotOf = (
  checks: CommandChecks,
  tree: Revision,
): CommandChecks => ({
  ...checks,
  snapshot: new SnapshotObserved({
    check: { tree, passedRawChecks: true, driftPaths: [] },
  }),
})
