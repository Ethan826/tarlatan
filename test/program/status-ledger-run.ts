// How the tests of the finding ledger in `status` and `next` (dogfood-54)
// run them: over a session harness's read-only context with the log
// replaced by a made-up one of the case's events and the state directory
// by a made-up one (status-ledger-directory.ts), and `tl account` over the
// same log and directory. `next --json` is read back through its own
// schema, as a script reads it.
import { Effect, Option, Schema, Struct } from "effect"
import type { LedgerEntry } from "../../src/domain/account-ledger.ts"
import { type NextReport, NextSummary } from "../../src/domain/next.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { account } from "../../src/program/account.ts"
import { next } from "../../src/program/next.ts"
import { status } from "../../src/program/status.ts"
import type { AccountStateFiles } from "../../src/program/account-copies.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import type { StatusReport } from "../../src/program/status-report.ts"
import { logOf } from "../features/account-fixtures.ts"
import { fakeGit } from "./account-fake-git.ts"
import { stateDir } from "./account-state-files.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  type StatusDirectory,
  type StatusFiles,
  statusFiles,
} from "./status-ledger-directory.ts"

/**
 * `harness`'s status context over the log of `events` and the made-up
 * directory `files`, the ledger reading it through `ledgerFiles` (`files`'
 * own reads unless given); close's HEAD is not read.
 */
export const ledgerContext = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: StatusFiles,
  ledgerFiles: AccountStateFiles = files.files,
): StatusContext => ({
  ...harness.status,
  capabilities: {
    ...harness.status.capabilities,
    log: { readFrom: () => Effect.succeed(logOf(events)) },
    stateFiles: files.stateFiles,
    regularFilePresent: files.present,
    stateDirectory: { files: ledgerFiles, stateDir },
    readSessionHead: Option.none(),
  },
})

/**
 * `status` and `next` over `events` and the made-up `directory`, its
 * listing failing with `listingFails` when given, and every listing and
 * read they made of it.
 */
export const statusAndNext = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  directory: StatusDirectory,
  listingFails?: string,
) =>
  Effect.gen(function* () {
    const files = statusFiles(directory, listingFails)
    const context = ledgerContext(harness, events, files)
    const report = yield* status(context)
    const summary = yield* nextOver(context, files)
    return { report, summary, trace: files.trace }
  })

/** `next` over `context`, the made-up directory's files present by `files`. */
export const nextOver = (context: StatusContext, files: StatusFiles) =>
  next({ status: context, stateDir, present: files.present })

/** `next`'s text, one string per line. */
export const linesOf = (report: NextReport): ReadonlyArray<string> =>
  renderNext(report).split("\n")

/** `next --json` as printed text. */
const printedJson = Schema.fromJsonString(NextReportJson)

/** `next --json` printed, then read back through its own schema. */
export const jsonRoundTrip = (report: NextReport) =>
  Effect.flatMap(
    Schema.encodeEffect(printedJson)(report),
    Schema.decodeUnknownEffect(printedJson),
  )

/** The ledger entries of `next --json`, read back; none without a summary. */
export const jsonEntriesOf = (report: NextReport) =>
  Effect.map(jsonRoundTrip(report), entriesIn)

/** A status report without its finding ledger, to compare the rest. */
export const statusWithoutLedger = (report: StatusReport) =>
  Struct.omit(report, ["findingLedger"])

/** `next`'s report without its finding ledger, to compare the rest. */
export const nextWithoutLedger = (report: NextReport) =>
  Schema.is(NextSummary)(report)
    ? Struct.omit(report, ["findingLedger"])
    : report

/** A report's ledger entries; none for a missing state. */
const entriesIn = (report: NextReport): ReadonlyArray<LedgerEntry> =>
  Schema.is(NextSummary)(report) ? report.findingLedger.entries : []

/** `status` over `ledgerContext`'s context. */
export const statusOver = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: StatusFiles,
  ledgerFiles?: AccountStateFiles,
) => status(ledgerContext(harness, events, files, ledgerFiles))

/**
 * `tl account`'s section "Findings" for the log of `events`, its state
 * directory read through `files`, git a made-up one with no tree.
 */
export const accountEntries = (
  events: ReadonlyArray<ProjectEvent>,
  files: AccountStateFiles,
) =>
  Effect.map(
    account(
      {
        capabilities: {
          log: { readFrom: () => Effect.succeed(logOf(events)) },
          prepareGit: Effect.succeed(() => fakeGit({}).git),
          stateFiles: files,
        },
        settings: { logPath: `${stateDir}/log.sqlite`, stateDir },
      },
      Option.none(),
    ),
    (built) => built.findings,
  )
