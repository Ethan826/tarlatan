// `status` in production reports the store format versions: the log's and the
// ledger's, as read, with no finding for a log at 1 or 2, no ledger version
// when no target is in force or no ledger file exists, and the log at 2 once
// `session open` has raised it.
// Split from production-status.test.ts; its full header is in
// production-status-p6-finding.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { readdirSync, rmSync, writeFileSync } from "node:fs"
import { setVersion, versionOf } from "../runtime/store-version-fixtures.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"
import { ledgerPath } from "./production-harness-ledger.ts"
import { openedSession, succeeded } from "./production-harness-run.ts"

/**
 * The store versions status printed, kept as printed so a missing key stays
 * missing.
 */
const ShownStoreVersions = Schema.fromJsonString(
  Schema.Struct({ storeVersions: Schema.Unknown }),
)

/** The `storeVersions` `status` printed for the layout's own configuration. */
const shownStoreVersions = (layout: Layout) =>
  Effect.map(
    Effect.flatMap(succeeded(layout, ["status"]), (run) =>
      Schema.decodeUnknownEffect(ShownStoreVersions)(Arr.join(run.out, "\n")),
    ),
    (shown) => shown.storeVersions,
  )

const logOf = (layout: Layout) => `${layout.state}/log.sqlite`

// A log at 1 beside a ledger at 0, which only a raw value can show: a
// stamped ledger would read 1. Since dogfood-8 `session open` appends
// `SnapshotKept` and raises the log to 2, so the log is set back to 1
// after the open.
const rawVersionsShown = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* setVersion(ledgerPath(layout), 0)
      yield* setVersion(logOf(layout), 1)
      expect(yield* versionOf(logOf(layout))).toBe(1)
      expect(yield* shownStoreVersions(layout)).toStrictEqual({
        log: 1,
        ledger: 0,
      })
      expect(yield* versionOf(ledgerPath(layout))).toBe(0)
    }),
  )

/** The store versions and the findings status printed, kept as printed. */
const ShownVersionsAndFindings = Schema.fromJsonString(
  Schema.Struct({
    storeVersions: Schema.Unknown,
    findings: Schema.Array(Schema.Unknown),
  }),
)

/**
 * The `storeVersions` and `findings` `status` printed for the layout's own
 * configuration.
 */
const shownVersionsAndFindings = (layout: Layout) =>
  Effect.flatMap(succeeded(layout, ["status"]), (run) =>
    Schema.decodeUnknownEffect(ShownVersionsAndFindings)(
      Arr.join(run.out, "\n"),
    ),
  )

// v0.2.0 (dogfood-6): a log at 1, not yet raised, and a log at 2 are both
// read; status shows each raw value and gives no finding for either. The
// open raises the log to 2 (dogfood-8), so the log at 1 is set after it.
const logAtOneAndTwoShown = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* setVersion(logOf(layout), 1)
      expect(yield* versionOf(logOf(layout))).toBe(1)
      expect(yield* shownVersionsAndFindings(layout)).toStrictEqual({
        storeVersions: { log: 1, ledger: 1 },
        findings: [],
      })
      yield* setVersion(logOf(layout), 2)
      expect(yield* shownVersionsAndFindings(layout)).toStrictEqual({
        storeVersions: { log: 2, ledger: 1 },
        findings: [],
      })
      expect(yield* versionOf(logOf(layout))).toBe(2)
    }),
  )

const noTargetOmitsLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* setVersion(logOf(layout), 1)
      writeFileSync(`${layout.state}/target-binding.json`, "{ damaged")
      expect(yield* shownStoreVersions(layout)).toStrictEqual({ log: 1 })
    }),
  )

const noLedgerFileOmitsLedger = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* setVersion(logOf(layout), 1)
      Arr.forEach(readdirSync(layout.ledgerDir), (name) => {
        rmSync(`${layout.ledgerDir}/${name}`, {
          recursive: false,
          force: false,
        })
      })
      expect(yield* shownStoreVersions(layout)).toStrictEqual({ log: 1 })
    }),
  )

// The raised cases beside the ones above (dogfood-8): `session open`
// appends `SnapshotKept`, which v0.1.1 does not decode, so the first
// session opened by v0.2.0 raised the log to 2 in its own batch. Since
// dogfood-24 the same batch holds `PolicyRecorded`, which needs format 5,
// so the open raises the log to 5 (owner ruling 15, F10), and status shows
// 5 with no finding, with and without a ledger file.
const openRaisesLog = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      expect(yield* versionOf(logOf(layout))).toBe(5)
      expect(yield* shownVersionsAndFindings(layout)).toStrictEqual({
        storeVersions: { log: 5, ledger: 1 },
        findings: [],
      })
      Arr.forEach(readdirSync(layout.ledgerDir), (name) => {
        rmSync(`${layout.ledgerDir}/${name}`, {
          recursive: false,
          force: false,
        })
      })
      expect(yield* shownStoreVersions(layout)).toStrictEqual({ log: 5 })
    }),
  )

describe("status in production: store format versions (dogfood-5)", () => {
  it.effect(
    "shows the log's and the ledger's versions as read, and stamps neither",
    rawVersionsShown,
    endToEndMillis,
  )
  it.effect(
    "shows a log at 1 and a log at 2 as read, with no finding (dogfood-6)",
    logAtOneAndTwoShown,
    endToEndMillis,
  )
  it.effect(
    "shows no ledger version when no target is in force",
    noTargetOmitsLedger,
    endToEndMillis,
  )
  it.effect(
    "shows no ledger version when no ledger file is found",
    noLedgerFileOmitsLedger,
    endToEndMillis,
  )
  it.effect(
    "shows the log at 5 after the first session open raised it (dogfood-24)",
    openRaisesLog,
    endToEndMillis,
  )
})
