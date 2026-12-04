// Shared steps of the production attribute tests: Waxwing's line and the
// allowance that enables it.
import { configOf, type Layout, writeConfig } from "./production-harness.ts"

/** Waxwing's one approved line. */
export const waxwingLine = "*.wxw linguist-language=Rust"

/** A configuration whose allowance names `rootLines`. */
export const allowing = (layout: Layout, rootLines: ReadonlyArray<string>) =>
  writeConfig(layout, configOf(layout, { attributeAllowance: { rootLines } }))
