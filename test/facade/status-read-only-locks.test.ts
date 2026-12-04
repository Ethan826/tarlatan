// `tarlatan status` is read-only: it reads the shared ledger and a missing one
// without changing the files, and it takes no lock, so it still reports while
// another process holds the project's write lock.
// Split from status-read-only.test.ts; its full header is in
// status-read-only.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Clock, Effect, Schema } from "effect"
import { existsSync, readdirSync, rmSync } from "node:fs"
import { main } from "../../src/facade/cli.ts"
import { productionStatus } from "../../src/program/production-status.ts"
import * as statusReport from "../../src/program/production-status-report.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { awaitExit, startChild } from "../runtime/child-process.ts"
import { filesOf } from "./state-snapshot.ts"
import {
  noClients,
  configIn,
  existingState,
  withDirectory,
} from "./status-read-only-fixtures.ts"

/** How long the other process holds the ledger's write lock, in milliseconds.
 * */
const holdMillis = 3_000

/** Status must answer well before the lock is released, in milliseconds. */
const answerWithinMillis = 1_500

const answersUnderWriteLock = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    yield* existingState(dir)
    const config = configIn(dir, stateDir)
    const child = yield* startChild(
      "hold-ledger-write.ts",
      `${dir}/ledger/ledger.sqlite`,
      `${dir}/ready`,
      [String(holdMillis)],
    )
    const started = yield* Clock.currentTimeMillis
    expect(yield* main(["--config", config, "status"], noClients)).toBe(0)
    expect((yield* Clock.currentTimeMillis) - started).toBeLessThan(
      answerWithinMillis,
    )
    expect(yield* awaitExit(child)).toBe(0)
  })

const sharedLedgerRead = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    yield* existingState(dir)
    const config = configIn(dir, stateDir)
    const before = filesOf(`${dir}/ledger`)
    const outcome = yield* Effect.scoped(productionStatus(config, noClients))
    expect(
      Schema.is(statusReport.ProductionStatusReport)(outcome) &&
        outcome.report.ledgerFound,
    ).toBe(true)
    expect(existsSync(`${stateDir}/ledger.sqlite`)).toBe(false)
    expect(filesOf(`${dir}/ledger`)).toEqual(before)
  })

const missingSharedLedgerEmpty = (dir: string) =>
  Effect.gen(function* () {
    const stateDir = `${dir}/state`
    yield* existingState(dir)
    for (const name of readdirSync(`${dir}/ledger`))
      rmSync(`${dir}/ledger/${name}`, { recursive: false, force: false })
    const config = configIn(dir, stateDir)
    const before = filesOf(dir)
    const outcome = yield* Effect.scoped(productionStatus(config, noClients))
    expect(
      Schema.is(statusReport.ProductionStatusReport)(outcome) &&
        !outcome.report.ledgerFound,
    ).toBe(true)
    expect(readdirSync(`${dir}/ledger`)).toEqual([])
    expect(filesOf(dir)).toEqual(before)
  })

describe("tarlatan status", () => {
  it.live(
    "reads the shared ledger in the ledger directory, and leaves it as it was",
    () => withDirectory(sharedLedgerRead),
    endToEndMillis,
  )

  it.live(
    "reads a missing shared ledger as empty and creates none",
    () => withDirectory(missingSharedLedgerEmpty),
    endToEndMillis,
  )

  it.live("answers while another process holds the ledger's write lock", () =>
    Effect.scoped(withDirectory(answersUnderWriteLock)),
  )
})
