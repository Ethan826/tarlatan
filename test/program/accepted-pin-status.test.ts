// Dogfood-29 ruling 5: `status` shows a Codex pin's trust wherever it
// shows the pin. `reviewProfile` and `editingProfile` gain `trust` after
// `matches`: `PinVerified`, `PinAccepted` with the entry's note, or
// `PinUnverified`; `matches` keeps its meaning, so it is false for an
// accepted pin. `StateMissing`'s `reviewProfile` shows the same, and the
// facade's raw `status` text holds `trust` as the key after `matches`.
// Counterexamples: `matches` redefined; `trust` missing from the
// serialized result or out of order; `trust` taken from `matches`; the
// configuration's `acceptedPins` not reaching status.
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
import {
  accepted,
  acceptedEntry,
  acceptedNote,
  acceptedVersion,
  unaccepted,
  verifiedVersion,
} from "./accepted-pin-harness.ts"
import {
  endToEndMillis,
  fakeCodex,
  pins,
  script,
} from "./production-harness-clients.ts"
import {
  configOf,
  withLayout,
  writeConfig,
} from "./production-harness-layout.ts"
import { profileKeyOrder } from "./codex-model-harness.ts"
import { capturing, cli, openedSession } from "./production-harness-run.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** A profile's pin as status shows it, with `trust`. */
const shown = (configured: string, matches: boolean, trust: unknown) => ({
  configured,
  model: "gpt-6.2-sol",
  verified: verifiedVersion,
  verifiedModel: "gpt-6.2-sol",
  matches,
  trust,
})

/** The keys of a profile's pin, in the order status gives them. */
const keyOrder = profileKeyOrder

const profilesShowTrust = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const verified = yield* status(harness.status)
    const isVerified = shown(verifiedVersion, true, new PinVerified())
    expect([verified.reviewProfile, verified.editingProfile]).toEqual([
      isVerified,
      isVerified,
    ])
    const owned = yield* status(accepted(harness).status)
    const isAccepted = shown(
      acceptedVersion,
      false,
      new PinAccepted({ note: acceptedNote }),
    )
    expect([owned.reviewProfile, owned.editingProfile]).toEqual([
      isAccepted,
      isAccepted,
    ])
    expect(Object.keys(owned.reviewProfile)).toEqual(keyOrder)
    expect(Object.keys(owned.editingProfile)).toEqual(keyOrder)
    const refused = yield* status(unaccepted(harness).status)
    const isRefused = shown(acceptedVersion, false, new PinUnverified())
    expect([refused.reviewProfile, refused.editingProfile]).toEqual([
      isRefused,
      isRefused,
    ])
  })

/**
 * Writes a configuration whose state directory is `stateDir`, with the
 * Codex pin `codex` and `acceptedPins` `entries`; returns its path.
 */
const configWith = (
  dir: string,
  stateDir: string,
  codex: string,
  entries: ReadonlyArray<unknown>,
) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: { [Clients.Claude]: "2.1.328 (Claude Code)", [Clients.Codex]: codex },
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

const stateMissingShowsTrust = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    mkdirSync(stateDir)
    const entries = [acceptedEntry]
    const verified = configWith(dir, stateDir, verifiedVersion, entries)
    expect(yield* missingProfile(verified)).toEqual(
      shown(verifiedVersion, true, new PinVerified()),
    )
    const owned = configWith(dir, stateDir, acceptedVersion, entries)
    expect(yield* missingProfile(owned)).toEqual(
      shown(acceptedVersion, false, new PinAccepted({ note: acceptedNote })),
    )
    expect(
      yield* missingProfile(configWith(dir, stateDir, acceptedVersion, [])),
    ).toEqual(shown(acceptedVersion, false, new PinUnverified()))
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

const rawTextHoldsTrust = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    mkdirSync(stateDir)
    const text = yield* printedStatus(
      configWith(dir, stateDir, acceptedVersion, [acceptedEntry]),
    )
    expect(text).toMatch(
      new RegExp(
        '"configured": "codex-cli 0\\.174\\.0",\\s*' +
          '"model": "gpt-6\\.2-sol",\\s*' +
          '"verified": "codex-cli 0\\.170\\.0",\\s*' +
          '"verifiedModel": "gpt-6\\.2-sol",\\s*' +
          '"matches": false,\\s*' +
          '"trust": \\{\\s*"_tag": "PinAccepted",\\s*' +
          `"note": "${acceptedNote.replaceAll(".", "\\.")}"\\s*\\}\\s*\\}`,
      ),
    )
    const verified = yield* printedStatus(
      configWith(dir, stateDir, verifiedVersion, []),
    )
    expect(verified).toMatch(
      /"matches": true,\s*"trust": \{\s*"_tag": "PinVerified"\s*\}\s*\}/,
    )
  })

/** The fake `codex`, printing 0.174.0 for `--version`. */
const codexAt174 = fakeCodex.replace(
  `echo '${pins[Clients.Codex]}'`,
  `echo '${acceptedVersion}'`,
)

/** `text` with every regular-expression metacharacter escaped. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * The serialized profile `name` with the accepted pin, its keys in
 * order: `trust` after `matches`, and since dogfood-31 `model` after
 * `configured` and `verifiedModel` after `verified`.
 */
const acceptedProfileText = (name: string) =>
  new RegExp(
    `"${name}": \\{\\s*` +
      `"configured": "${literal(acceptedVersion)}",\\s*` +
      '"model": "gpt-6\\.2-sol",\\s*' +
      `"verified": "${literal(verifiedVersion)}",\\s*` +
      '"verifiedModel": "gpt-6\\.2-sol",\\s*' +
      '"matches": false,\\s*' +
      '"trust": \\{\\s*"_tag": "PinAccepted",\\s*' +
      `"note": "${literal(acceptedNote)}"\\s*\\}\\s*\\}`,
  )

const reportTextHoldsTrust = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      script(`${layout.bin}/codex`, codexAt174)
      writeConfig(
        layout,
        configOf(layout, {
          pins: { ...pins, [Clients.Codex]: acceptedVersion },
          acceptedPins: [acceptedEntry],
        }),
      )
      yield* openedSession(layout)
      const run = yield* cli(layout, ["status"])
      expect(run.status).toBe(0)
      const text = run.out.join("\n")
      expect(text).toMatch(/"report": \{/)
      expect(text).toMatch(acceptedProfileText("reviewProfile"))
      expect(text).toMatch(acceptedProfileText("editingProfile"))
    }),
  )

describe("status shows the Codex pin's trust (ruling 5)", () => {
  it.effect("in reviewProfile and editingProfile, after matches", () =>
    withHarness({}, profilesShowTrust),
  )
  it.effect(
    "in StateMissing's reviewProfile",
    () => withDirectory(stateMissingShowsTrust),
    endToEndMillis,
  )
  it.effect(
    "in the facade's raw JSON text, the key after matches",
    () => withDirectory(rawTextHoldsTrust),
    endToEndMillis,
  )
  it.effect(
    "in the facade's raw JSON text with a project log, both profiles",
    reportTextHoldsTrust,
    endToEndMillis,
  )
})
