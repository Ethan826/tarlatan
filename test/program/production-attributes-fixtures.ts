// Shared steps of the production attribute tests: Waxwing's line and the
// allowance that enables it.
// Split from production-attributes.test.ts; its full header is in
// production-attributes.test.ts.
import {
  configOf,
  type Layout,
  writeConfig,
} from "./production-harness-layout.ts"

/** Waxwing's one approved line. */
export const waxwingLine = "*.wxw linguist-language=Rust"

/** A configuration whose allowance names `rootLines`. */
export const allowing = (layout: Layout, rootLines: ReadonlyArray<string>) =>
  writeConfig(layout, configOf(layout, { attributeAllowance: { rootLines } }))
