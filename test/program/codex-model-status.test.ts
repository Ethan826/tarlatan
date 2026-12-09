// Dogfood-31 ruling 5: `reviewProfile` and `editingProfile` gain `model`,
// the configured model, after `configured`, and `verifiedModel` after
// `verified`; `matches` keeps its meaning for the version; `trust` judges
// the pair. So with the verified version and a model no entry names,
// `matches` is true and `trust` is `PinUnverified`. `StateMissing`'s
// `reviewProfile` shows the same, and the facade's raw `status` text holds
// the six keys in that order. Counterexamples: `trust` from the version
// alone; `matches` redefined; `model` missing from the serialized result
// or out of order.
import { describe, expect, it } from "@effect/vitest"
import { Console, Effect } from "effect"
import { mkdirSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  PinAccepted,
  PinUnverified,
  PinVerified,
} from "../../src/domain/profiles.ts"
import { main } from "../../src/facade/cli.ts"
import { productionStatus } from "../../src/program/production-status.ts"
import { status } from "../../src/program/status.ts"
import {
  noClients,
  withDirectory,
} from "../facade/status-read-only-fixtures.ts"
import { acceptedVersion, verifiedVersion } from "./accepted-pin-harness.ts"
import {
  modelling,
  offeredModel,
  pairAccepted,
  pairEntry,
  pairNote,
  profileKeyOrder,
} from "./codex-model-harness.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { capturing } from "./production-harness-run.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** The model both profiles were verified with. */
const verifiedModel = "gpt-6.2-sol"

/** A profile's pin as status shows it. */
const shown = (
  configured: string,
  model: string,
  matches: boolean,
  trust: unknown,
) => ({
  configured,
  model,
  verified: verifiedVersion,
  verifiedModel,
  matches,
  trust,
})

/** Both profiles of `harness`'s status. */
const profilesOf = (harness: Harness) =>
  Effect.map(status(harness.status), (report) => [
    report.reviewProfile,
    report.editingProfile,
  ])

const profilesShowModel = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const verified = shown(
      verifiedVersion,
      verifiedModel,
      true,
      new PinVerified(),
    )
    expect(yield* profilesOf(harness)).toEqual([verified, verified])
    const accepted = shown(
      acceptedVersion,
      offeredModel,
      false,
      new PinAccepted({ note: pairNote }),
    )
    const owned = yield* profilesOf(pairAccepted(harness))
    expect(owned).toEqual([accepted, accepted])
    for (const profile of owned) {
      expect(Object.keys(profile)).toEqual(profileKeyOrder)
    }
    const offModel = shown(
      verifiedVersion,
      offeredModel,
      true,
      new PinUnverified(),
    )
    expect(yield* profilesOf(modelling(harness, offeredModel))).toEqual([
      offModel,
      offModel,
    ])
  })

/**
 * Writes a configuration whose state directory is `stateDir`, with the
 * Codex pin `codex`, `models` `models` (absent when undefined) and
 * `acceptedPins` `entries`; returns its path.
 */
const configWith = (
  dir: string,
  codex: string,
  models: unknown,
  entries: ReadonlyArray<unknown>,
) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir: `${dir}/state`,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: { [Clients.Claude]: "2.1.328 (Claude Code)", [Clients.Codex]: codex },
    ...(models === undefined ? {} : { models }),
    acceptedPins: entries,
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

/** `StateMissing`'s `reviewProfile` over the configuration at `config`. */
const missingProfile = (config: string) =>
  Effect.map(Effect.scoped(productionStatus(config, noClients)), (outcome) =>
    "reviewProfile" in outcome ? outcome.reviewProfile : outcome,
  )

/** `models` naming `gpt-6-sol`. */
const offeredModels = { [Clients.Codex]: offeredModel }

const stateMissingShowsModel = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    expect(
      yield* missingProfile(configWith(dir, verifiedVersion, undefined, [])),
    ).toEqual(shown(verifiedVersion, verifiedModel, true, new PinVerified()))
    const owned = configWith(dir, acceptedVersion, offeredModels, [pairEntry])
    expect(yield* missingProfile(owned)).toEqual(
      shown(
        acceptedVersion,
        offeredModel,
        false,
        new PinAccepted({ note: pairNote }),
      ),
    )
    const offModel = configWith(dir, verifiedVersion, offeredModels, [])
    expect(yield* missingProfile(offModel)).toEqual(
      shown(verifiedVersion, offeredModel, true, new PinUnverified()),
    )
  })

/** What `status` printed on stdout over the configuration at `config`. */
const printedStatus = (config: string) =>
  Effect.gen(function* () {
    const out: Array<string> = []
    const err: Array<string> = []
    const exit = yield* Effect.provideService(
      main(["--config", config, "status"], noClients),
      Console.Console,
      capturing(out, err),
    )
    expect(exit).toBe(0)
    return out.join("\n")
  })

/** `text` with every regular-expression metacharacter escaped. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const rawTextHoldsModel = (dir: string) =>
  Effect.gen(function* () {
    mkdirSync(`${dir}/state`)
    const text = yield* printedStatus(
      configWith(dir, acceptedVersion, offeredModels, [pairEntry]),
    )
    expect(text).toMatch(
      new RegExp(
        `"configured": "${literal(acceptedVersion)}",\\s*` +
          `"model": "${literal(offeredModel)}",\\s*` +
          `"verified": "${literal(verifiedVersion)}",\\s*` +
          `"verifiedModel": "${literal(verifiedModel)}",\\s*` +
          '"matches": false,\\s*' +
          '"trust": \\{\\s*"_tag": "PinAccepted",\\s*' +
          `"note": "${literal(pairNote)}"\\s*\\}\\s*\\}`,
      ),
    )
    const offModel = yield* printedStatus(
      configWith(dir, verifiedVersion, offeredModels, []),
    )
    expect(offModel).toMatch(
      new RegExp(
        `"model": "${literal(offeredModel)}",\\s*` +
          `"verified": "${literal(verifiedVersion)}",\\s*` +
          `"verifiedModel": "${literal(verifiedModel)}",\\s*` +
          '"matches": true,\\s*' +
          '"trust": \\{\\s*"_tag": "PinUnverified"\\s*\\}\\s*\\}',
      ),
    )
  })

describe("status shows the configured model (ruling 5)", () => {
  it.effect("in reviewProfile and editingProfile, in order", () =>
    withHarness({}, profilesShowModel),
  )
  it.effect(
    "in StateMissing's reviewProfile",
    () => withDirectory(stateMissingShowsModel),
    endToEndMillis,
  )
  it.effect(
    "in the facade's raw JSON text, the keys in order",
    () => withDirectory(rawTextHoldsModel),
    endToEndMillis,
  )
})
