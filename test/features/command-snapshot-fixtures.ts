// Shared snapshots and drift of the command rule tests (dogfood-22 owner
// rulings 5 and 6): a snapshot observed on a tree, one that failed the raw
// checks, and the `Drift` of a snapshot against the fixtures' current tree.
import type { PathChange } from "../../src/domain/change-events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { SnapshotObserved } from "../../src/features/command-checks.ts"
import { Drift, driftNext } from "../../src/features/command-refusals-drift.ts"
import { treeA, treeB } from "./session-fixtures.ts"

/** A snapshot observed on `tree`, passing the raw checks unless told. */
export const observed = (
  tree: Revision,
  passedRawChecks = true,
  driftPaths: ReadonlyArray<PathChange> = [],
) => new SnapshotObserved({ check: { tree, passedRawChecks, driftPaths } })

/** A snapshot taken that failed the raw checks. */
export const refusedSnapshot = observed(treeB, false)

/**
 * The `Drift` of a snapshot on `found` against the fixtures' current tree
 * `current` (treeA by default), with `paths` and none beyond.
 */
export const drift = (
  found: Revision,
  paths: ReadonlyArray<PathChange> = [],
  current: Revision = treeA,
) => new Drift({ current, found, paths, pathsBeyond: 0, next: driftNext })
