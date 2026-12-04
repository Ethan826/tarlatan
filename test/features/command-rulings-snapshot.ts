import { type CommandChecks } from "../../src/features/command-rules.ts"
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
