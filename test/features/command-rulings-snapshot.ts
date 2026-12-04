// Shared step of the ruling-rule tests: a command's checks with a snapshot of a
// given tree that passed the raw checks.
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Option } from "effect"

/** The checks with a snapshot of `tree`, which passed the raw checks. */
export const snapshotOf = (
  checks: CommandChecks,
  tree: Revision,
): CommandChecks => ({
  ...checks,
  snapshot: Option.some({ tree, passedRawChecks: true }),
})
