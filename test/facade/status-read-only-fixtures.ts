// Shared steps of the read-only `status` tests: a state directory with a
// verified or absent client, a configuration and an existing ledger and log.
// Split from status-read-only.test.ts; its full header is in
// status-read-only.test.ts.
import { Effect } from "effect"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { Clients } from "../../src/domain/clients.ts"
import { HoldCreated, LogPosition } from "../../src/domain/events.ts"
import { Failure } from "../../src/domain/holds.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { Windows } from "../../src/domain/window.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { reading } from "../program/session-harness-constants.ts"

/** An environment in which no client binary can be found. */
export const noClients = { PATH: "/nonexistent-tarlatan-path" }

/** How long the stores here wait for a lock, in milliseconds. */
const busyMillis = 50

/** The Codex version the review profile was verified on, which the
 * configurations here pin by default. */
export const verifiedCodex = "codex-cli 0.170.0"

/**
 * Writes a configuration file whose state directory is `stateDir` and
 * whose Codex pin is `codexPin`, and returns its path.
 */
export const configIn = (
  dir: string,
  stateDir: string,
  codexPin = verifiedCodex,
) => {
  const path = `${dir}/tarlatan.json`
  const config = {
    projectId: "alpha",
    stateDir,
    ownerCheckout: `${dir}/owner`,
    supervisor: { path: `${dir}/supervisor`, name: "alpha" },
    ledgerDir: `${dir}/ledger`,
    attributeAllowance: { rootLines: [] },
    pins: {
      [Clients.Claude]: "2.1.328 (Claude Code)",
      [Clients.Codex]: codexPin,
    },
  }
  writeFileSync(path, JSON.stringify(config))
  return path
}

/**
 * A state directory with a log holding a failure hold, and the shared
 * ledger directory `configIn` names (batch review B09) with a ledger
 * holding two readings.
 */
export const existingState = (dir: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      mkdirSync(`${dir}/state`)
      mkdirSync(`${dir}/ledger`)
      const log = yield* openProjectLog(`${dir}/state/log.sqlite`, busyMillis)
      const hold = new Failure({
        opId: OpId.make("op-0"),
        outcome: new Unclassified(),
      })
      yield* log.append(LogPosition.make(0), [new HoldCreated({ hold })])
      const ledger = yield* openLedger(
        `${dir}/ledger/ledger.sqlite`,
        busyMillis,
      )
      yield* ledger.transact((tx) =>
        tx.append([reading(Windows.FiveHour), reading(Windows.Weekly)]),
      )
    }),
  )

export const withDirectory = <A, E, R>(
  use: (dir: string) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-status-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )
