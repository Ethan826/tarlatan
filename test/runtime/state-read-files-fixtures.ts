// Shared steps of the read-only reader tests: the busy wait, a directory, a
// written log and ledger and the stores at a path.
// Split from state-read-files.test.ts; its full header is in
// state-read-files.test.ts.
import { Effect } from "effect"
import type { Scope } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { LedgerBound, LogPosition } from "../../src/domain/events.ts"
import { Windows } from "../../src/domain/window.ts"
import { openLedger } from "../../src/runtime/ledger-sqlite.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { reading } from "../program/session-harness-constants.ts"
import { setVersion } from "./store-version-fixtures.ts"

export const busyMillis = 50

export const withDir = <A, E>(
  use: (dir: string) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-read-files-`)
  return Effect.ensuring(
    Effect.scoped(use(dir)),
    Effect.sync(() => {
      rmSync(dir, { recursive: true, force: true })
    }),
  )
}

export const writtenLog = (path: string) =>
  Effect.scoped(
    Effect.flatMap(openProjectLog(path, busyMillis), (log) =>
      log.append(LogPosition.make(0), [
        new LedgerBound({ path: "/ledger/ledger.sqlite" }),
      ]),
    ),
  )

export const writtenLedger = (path: string) =>
  Effect.scoped(
    Effect.flatMap(openLedger(path, busyMillis), (ledger) =>
      ledger.transact((tx) =>
        tx.append([reading(Windows.FiveHour), reading(Windows.Weekly)]),
      ),
    ),
  )

// The readers and the store format version (dogfood-5): they expose the
// version as read and stamp nothing, and a newer or negative store fails
// the open before any row is read.
export const logAt = (dir: string) => `${dir}/log.sqlite`

export const ledgerAt = (dir: string) => `${dir}/ledger.sqlite`

/**
 * A log and a ledger written by this release, then set to `logVersion`
 * and `ledgerVersion` as v0.1.0, v0.1.1 or a newer release would leave
 * them. The stores have their own known versions (the log 3, the ledger
 * 1), so each gets its own version.
 */
export const storesAt = (
  dir: string,
  logVersion: number,
  ledgerVersion: number,
) =>
  Effect.gen(function* () {
    yield* writtenLog(logAt(dir))
    yield* writtenLedger(ledgerAt(dir))
    yield* setVersion(logAt(dir), logVersion)
    yield* setVersion(ledgerAt(dir), ledgerVersion)
  })
