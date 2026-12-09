// Test helper: dogfood-31's production-configuration tests
// (`codex-model-production.test.ts`, `codex-model-production-lines.test.ts`):
// the fake Codex at 0.174.0, the configuration file with Codex pinned to
// 0.174.0, `acceptedPins` and `models.codex`, `next`'s verdict on one line
// read through `productionNextWith`, and the argv the fake Codex recorded.
import { Effect, Match, Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { NextSummary, type NextVerdict } from "../../src/domain/next.ts"
import type { SessionCommand } from "../../src/domain/session.ts"
import { productionNextWith } from "../../src/program/production-status.ts"
import { readProcesses } from "../../src/runtime/processes.ts"
import { acceptedVersion } from "./accepted-pin-harness.ts"
import { lineOf } from "./next-order-fixtures.ts"
import { fakeCodex, pins } from "./production-harness-clients.ts"
import {
  configOf,
  type Layout,
  writeConfig,
} from "./production-harness-layout.ts"

/** The fake `codex`, printing 0.174.0 for `--version`. */
export const codexAt174 = fakeCodex.replace(
  `echo '${pins[Clients.Codex]}'`,
  `echo '${acceptedVersion}'`,
)

/**
 * Writes the layout's configuration with Codex pinned to 0.174.0,
 * `acceptedPins` holding `entries`, `models.codex` set to `model` when
 * given, and `extra`'s top-level keys (such as `clients`).
 */
export const configured = (
  layout: Layout,
  entries: ReadonlyArray<unknown>,
  model?: string,
  extra: Record<string, unknown> = {},
) =>
  writeConfig(
    layout,
    configOf(layout, {
      pins: { ...pins, [Clients.Codex]: acceptedVersion },
      acceptedPins: entries,
      ...(model === undefined ? {} : { models: { [Clients.Codex]: model } }),
      ...extra,
    }),
  )

/** A verdict as compared: allowed, or refused by name. */
const judged = (verdict: NextVerdict): ReadonlyArray<string> =>
  Match.valueTags(verdict, {
    NextAllowed: () => ["allowed"],
    NextAllowedWithWaive: () => ["allowed"],
    NextRefused: (refused) => refused.refusals,
  })

/**
 * `next`'s verdict, as compared, on the first line whose command `guard`
 * takes, read in production over `layout`; none when there is no such line.
 */
export const lineOver = (
  layout: Layout,
  guard: (command: SessionCommand) => boolean,
) =>
  Effect.gen(function* () {
    const report = yield* Effect.scoped(
      productionNextWith(readProcesses)(layout.configPath, {
        PATH: `${layout.bin}:/usr/bin:/bin`,
      }),
    )
    const summary = yield* Effect.fromOption(
      Option.liftPredicate(report, Schema.is(NextSummary)),
    )
    return Option.map(lineOf(summary, guard), (line) => judged(line.verdict))
  })

/** The argv the fake Codex recorded at its last launch, one per line. */
export const recordedArgv = (layout: Layout) =>
  readFileSync(`${layout.record}/codex-argv`, "utf8").split("\n")

/** The value after `-m` in the fake Codex's last recorded argv. */
export const recordedModel = (layout: Layout) => {
  const argv = recordedArgv(layout)
  return argv[argv.indexOf("-m") + 1]
}
