// Shared steps of the attribute-config tests: the `Plant` step type, the
// attributes file the marker filter reads, and the `includeIf` condition that
// names the supervisor's branches.
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import { markerDeclaration } from "./attribute-fixtures.ts"

/** Plants a source and returns the marker filter's marker. */
export type Plant = (
  dir: string,
  owner: string,
) => Effect.Effect<string, unknown>

/**
 * Writes the marker declaration to `<dir>/attributes` and returns that path.
 */
export const attributesFile = (dir: string) => {
  writeFileSync(`${dir}/attributes`, markerDeclaration)
  return `${dir}/attributes`
}

/** The condition that matches the supervisor's branches and not the owner's. */
export const onTarlatanBranch = "includeIf.onbranch:tarlatan/**.path"
