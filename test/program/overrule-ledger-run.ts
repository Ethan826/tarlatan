// How the tests of `overrule` outside a correction (dogfood-55) run it:
// over a session harness's context with the log replaced by a made-up one
// of the case's events, which keeps each batch appended, and the state
// directory by a made-up one (status-ledger-directory.ts), every read of
// it recorded; then `status`, `next` and `tl account` over the log as the
// command left it, as dogfood-54's tests run them (status-ledger-run.ts).
import { Effect, Option, Result, Schema } from "effect"
import { LogPosition } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import type { Refusal } from "../../src/features/command-refusals.ts"
import { refusalTag } from "../../src/features/next.ts"
import { overrule } from "../../src/program/rulings.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { status } from "../../src/program/status.ts"
import { logOf } from "../features/account-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { stateDir } from "./account-state-files.ts"
import { repository } from "./account-trees.ts"
import type { Harness } from "./session-harness-types.ts"
import { statusFiles } from "./status-ledger-directory.ts"
import { ledgerContext, nextOver } from "./status-ledger-run.ts"

/** A made-up state directory of regular files only. */
export type Files = Readonly<Record<string, Uint8Array>>

/** A bare id: no review named. */
export const bare = Option.none<OpId>()

/** `harness`'s context over the made-up `log` and `files`. */
const contextOver = (
  harness: Harness,
  log: Array<ProjectEvent>,
  batches: Array<ReadonlyArray<ProjectEvent>>,
  files: Files,
) => {
  const made = statusFiles(files)
  const context: SessionContext = {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      lock: Effect.void,
      log: {
        readFrom: () => Effect.succeed(logOf(log)),
        append: (_expected, events) =>
          Effect.sync(() => {
            batches.push(events)
            log.push(...events)
            return LogPosition.make(log.length)
          }),
      },
      readRegularFile: made.files.readRegularFile,
    },
    settings: { ...harness.context.settings, stateDir },
  }
  return { context, reads: made.trace.reads }
}

/**
 * `overrule` of `findingId`, qualified by `reviewOpId` when given, with
 * `note`, over `events` and `files`: its result, each batch it appended,
 * the log after it and each read it made of the state directory.
 */
export const overruleOver = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: Files,
  findingId: string,
  reviewOpId: Option.Option<OpId>,
  note = "Fixed by a logged change.",
) =>
  Effect.gen(function* () {
    const log = [...events]
    const batches: Array<ReadonlyArray<ProjectEvent>> = []
    const { context, reads } = contextOver(harness, log, batches, files)
    const result = yield* Effect.result(
      overrule(context, { findingId, reviewOpId, note }),
    )
    return { result, batches, log, reads }
  })

/**
 * The tags of the refusals `result` failed with; none when it succeeded
 * or failed otherwise.
 */
export const refusalTags = (
  result: Result.Result<unknown, unknown>,
): ReadonlyArray<string> => refusalsOf(result).map(refusalTag)

/**
 * The refusals `result` failed with, as values; none when it succeeded or
 * failed otherwise.
 */
export const refusalsOf = (
  result: Result.Result<unknown, unknown>,
): ReadonlyArray<Refusal> =>
  Result.match(result, {
    onSuccess: () => [],
    onFailure: (error) =>
      Schema.is(CommandRefused)(error) ? error.reasons : [],
  })

/**
 * `status`, `next` and `tl account` over `events` and `files`, as
 * dogfood-54's tests read them; the account over the constructed trees.
 */
export const shownAfter = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: Files,
) =>
  Effect.gen(function* () {
    const made = statusFiles(files)
    const context = ledgerContext(harness, events, made)
    const report = yield* status(context)
    const summary = yield* nextOver(context, made)
    const { built } = yield* justifiedOver(events, repository, files)
    return { report, summary, account: built }
  })
