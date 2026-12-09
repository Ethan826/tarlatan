// Test helper: the variations dogfood-31's Program tests make to the
// session harness, for its commands and its status alike: the configured
// Codex model, and an `acceptedPins` entry for the pair (`codex-cli
// 0.174.0`, `gpt-6-sol`) beside dogfood-29's version-only entry. Built on
// dogfood-29's helper, whose harness pins the verified version.
import type { Harness } from "./session-harness-types.ts"
import type { AcceptedPin } from "../../src/domain/client-pins.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  acceptedEntry,
  acceptedVersion,
  codexAt,
  verifiedVersion,
} from "./accepted-pin-harness.ts"

/** The model the work machine's login offers. */
export const offeredModel = "gpt-6-sol"

/**
 * The keys of a profile's pin in status, in order (dogfood-31 ruling 5):
 * `model` after `configured`, `verifiedModel` after `verified`.
 */
export const profileKeyOrder = [
  "configured",
  "model",
  "verified",
  "verifiedModel",
  "matches",
  "trust",
]

/** The owner's note on the accepted pair. */
export const pairNote = "E1 and E2 passed on 0.174.0 with gpt-6-sol."

/** The owner's entry accepting (`codex-cli 0.174.0`, `gpt-6-sol`). */
export const pairEntry: AcceptedPin = {
  client: Clients.Codex,
  version: acceptedVersion,
  note: pairNote,
  model: offeredModel,
}

/** `harness` with `models.codex` set to `model`, commands and status. */
export const modelling = (harness: Harness, model: string): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: {
      ...harness.context.settings,
      models: { [Clients.Codex]: model },
    },
  },
  status: {
    ...harness.status,
    settings: {
      ...harness.status.settings,
      models: { [Clients.Codex]: model },
    },
  },
})

/** The pair accepted, the installed Codex at 0.174.0. */
export const pairAccepted = (harness: Harness): Harness =>
  modelling(
    codexAt(harness, acceptedVersion, [pairEntry], acceptedVersion),
    offeredModel,
  )

/** Only the version 0.174.0 accepted, with `gpt-6-sol` configured. */
export const versionOnly = (harness: Harness): Harness =>
  modelling(
    codexAt(harness, acceptedVersion, [acceptedEntry], acceptedVersion),
    offeredModel,
  )

/** The pair accepted, the installed Codex at 0.170.0. */
export const pairOffInstalled = (harness: Harness): Harness =>
  modelling(
    codexAt(harness, acceptedVersion, [pairEntry], verifiedVersion),
    offeredModel,
  )

/**
 * The argv of each launch, in launch order, from the `from`th on (task
 * finding F3: a caller's whole argv, not its model alone, is compared).
 */
export const launchedArgvs = (
  harness: Harness,
  from = 0,
): ReadonlyArray<ReadonlyArray<string>> =>
  harness.client.launches.slice(from).map((launch) => launch.argv)

/**
 * The value after `-m` in each launch's argv, in launch order; `(no -m)`
 * for a launch without one, such as Claude's.
 */
export const launchedModels = (harness: Harness): ReadonlyArray<string> =>
  harness.client.launches.map((launch) =>
    launch.argv.includes("-m")
      ? (launch.argv[launch.argv.indexOf("-m") + 1] ?? "(no -m)")
      : "(no -m)",
  )
