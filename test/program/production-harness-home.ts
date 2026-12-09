// Test helper (dogfood-33 ruling 8): a CLI run that reaches the scratch
// directory, as a Codex review now does, gets the layout's fixture-local
// `HOME`, made on demand here; the shared CLI harness keeps omitting
// `HOME` and makes no such directory, so the tests of an unset `HOME`,
// and those that make their own `<root>/home`, keep their inputs (check
// C3).
import { existsSync, mkdirSync } from "node:fs"
import type { CliOptions } from "./production-harness-run.ts"
import type { Layout } from "./production-harness-layout.ts"

/** The layout's fixture-local `HOME`, made first when not there yet. */
export const fixtureHome = (layout: Layout): string => {
  if (!existsSync(layout.home)) mkdirSync(layout.home)
  return layout.home
}

/** `options` with the layout's own `HOME` ({@link fixtureHome}) added. */
export const withHome = (
  layout: Layout,
  options: CliOptions = {},
): CliOptions => ({
  ...options,
  env: { ...options.env, HOME: fixtureHome(layout) },
})
