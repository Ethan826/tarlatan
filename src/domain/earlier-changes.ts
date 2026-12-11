// A change logged before a brief's window, as the review and correction
// briefs show it (dogfood-37; design "Earlier logged changes in every
// later brief"): the change, and for each path it wrote whether the tree
// in front of the agent has there what the change wrote. Features
// computes it; Format renders it; Program runs the comparison.
import type { ChangeRecorded, PathChange } from "./change-events.ts"

/**
 * One path an earlier change wrote, with its status from the change, and
 * whether the brief's tree has at that path what the change wrote there
 * (`treeHasIt`): true exactly when the path is not among the paths that
 * differ between the change's `to` and the brief's tree (ruling 2). A path
 * the change deleted compares true while the tree also lacks it.
 */
export interface ComparedPath {
  readonly changed: PathChange
  readonly treeHasIt: boolean
}

/**
 * An earlier change and each of its paths compared, in the change's order
 * (dogfood-37 rulings 1 and 2).
 */
export interface EarlierChange {
  readonly change: ChangeRecorded
  readonly paths: ReadonlyArray<ComparedPath>
}
