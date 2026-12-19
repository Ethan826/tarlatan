// Shared fixtures of the Codex editing Program tests: a Codex-only policy,
// a context with a scratch directory, and a Codex edit.
import { Option } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  PolicySources,
  plainSettings,
  resolvedPolicy,
} from "../../src/domain/policy-sources.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import type { Harness } from "./session-harness-types.ts"

/** Codex implements and corrects and reviews every round, as configured. */
export const codexOnlyClients = resolvedPolicy(
  defaultSourcedPolicy,
  {
    ...noPolicySettings,
    ...plainSettings(Clients.Codex, Option.none()),
    implementer: Option.some(Clients.Codex),
    corrector: Option.some(Clients.Codex),
  },
  PolicySources.Configuration,
)

/** The harness's context with a scratch directory under its state. */
export const withScratch = (harness: Harness): SessionContext => {
  const scratchRoot = `${harness.dir}/scratch`
  mkdirSync(scratchRoot, 0o700)
  return {
    ...harness.context,
    settings: {
      ...harness.context.settings,
      testRoots: {
        ...harness.context.settings.testRoots,
        scratchRoot: Option.some(scratchRoot),
      },
    },
  }
}

/** Tarlatan's own configuration shape, with check commands and no tests. */
export const withChecksOnly = (harness: Harness): SessionContext => {
  const context = withScratch(harness)
  return {
    ...context,
    settings: {
      ...context.settings,
      checkCommands: ["bun run docs", "bun run check"],
      testCommands: [],
    },
  }
}

/** A Codex edit: writes the greeting and hands off its last message. */
export const codexEdit: ClientScript = {
  ...codexReview("Wrote the greeting."),
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Hello, world.\n")
  },
}
