// Test helper: the variations dogfood-29's Program tests make to the
// session harness, for its commands and its status alike: a client's
// configured pin, the configuration's `acceptedPins`, and the version a
// client's `--version` prints. The harness pins `codex-cli 0.170.0`, the
// verified version, and its fake Codex prints the same; here the owner
// accepts `codex-cli 0.174.0` with a note naming the probe record.
import { Boolean as Bool, Effect } from "effect"
import type { AcceptedPin } from "../../src/domain/client-pins.ts"
import { type Client, Clients } from "../../src/domain/clients.ts"
import type { ReadClientVersion } from "../../src/runtime/client-version.ts"
import { type Harness } from "./session-harness-types.ts"

/** The version every profile was verified on. */
export const verifiedVersion = "codex-cli 0.170.0"

/** The version the owner accepts in these tests. */
export const acceptedVersion = "codex-cli 0.174.0"

/** The owner's note on the accepted version. */
export const acceptedNote = "E1 and E2 passed on 0.174.0: probe-0174.md."

/** The owner's entry accepting {@link acceptedVersion}. */
export const acceptedEntry: AcceptedPin = {
  client: Clients.Codex,
  version: acceptedVersion,
  note: acceptedNote,
}

/** `harness` with `client` pinned to `pin`, for its commands and status. */
export const pinning = (
  harness: Harness,
  client: Client,
  pin: string,
): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: {
      ...harness.context.settings,
      pins: { ...harness.context.settings.pins, [client]: pin },
    },
  },
  status: {
    ...harness.status,
    settings: {
      ...harness.status.settings,
      pins: { ...harness.status.settings.pins, [client]: pin },
    },
  },
})

/** `harness` whose configuration accepts `entries`, commands and status. */
export const accepting = (
  harness: Harness,
  entries: ReadonlyArray<AcceptedPin>,
): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: { ...harness.context.settings, acceptedPins: entries },
  },
  status: {
    ...harness.status,
    settings: { ...harness.status.settings, acceptedPins: entries },
  },
})

/** `read`, with `client`'s `--version` printing `version` instead. */
const installedAs =
  (read: ReadClientVersion, client: Client, version: string) =>
  (asked: Client) =>
    Bool.match(asked === client, {
      onTrue: () =>
        Effect.succeed({ exitCode: 0, stdout: `${version}\n`, stderr: "" }),
      onFalse: () => read(asked),
    })

/** `harness` whose installed `client` prints `version`, commands and status. */
export const installing = (
  harness: Harness,
  client: Client,
  version: string,
): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      readClientVersion: installedAs(
        harness.context.capabilities.readClientVersion,
        client,
        version,
      ),
    },
  },
  status: {
    ...harness.status,
    capabilities: {
      ...harness.status.capabilities,
      readClientVersion: installedAs(
        harness.status.capabilities.readClientVersion,
        client,
        version,
      ),
    },
  },
})

/**
 * `harness` with the Codex pin `pin`, the entries `entries` and the
 * installed Codex printing `installed`.
 */
export const codexAt = (
  harness: Harness,
  pin: string,
  entries: ReadonlyArray<AcceptedPin>,
  installed: string,
): Harness =>
  installing(
    accepting(pinning(harness, Clients.Codex, pin), entries),
    Clients.Codex,
    installed,
  )

/** The pin 0.174.0 accepted, the installed Codex at 0.174.0. */
export const accepted = (harness: Harness): Harness =>
  codexAt(harness, acceptedVersion, [acceptedEntry], acceptedVersion)

/** The pin 0.174.0 accepted by no entry, the installed Codex at 0.174.0. */
export const unaccepted = (harness: Harness): Harness =>
  codexAt(harness, acceptedVersion, [], acceptedVersion)
