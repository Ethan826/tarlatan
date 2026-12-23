// The run of a check once its intent is appended (shared session record
// design, section 4; dogfood-26 ruling 4): the check's directory made in
// `<state>/checks/<opId>` with its `tmp`, the current tree exported into
// its `tree` with no git directory, then each entry in order, each through
// `tl-test`'s holder, the rest skipped once one is lost, a stopping entry
// fails or an output cannot be published, and the outcome from the
// endings. An export that fails runs nothing and gives
// `NotRun(ExportFailed)`, its reason shown on stderr.
import { Array as Arr, Effect, Option, Result } from "effect"
import {
  type CheckEnding,
  CheckNotRunReasons,
  type CheckOutcome,
  NotRun,
} from "../domain/check-endings.ts"
import type {
  CheckCommandRecorded,
  CheckIntended,
} from "../domain/check-events.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { checkEnvironment } from "../features/client-environment.ts"
import { checkOutcome, stopsTheRest } from "../features/check-outcome.ts"
import { type PlannedEntry, plannedEntries } from "../features/check-plan.ts"
import type { StateFileFailed } from "../runtime/state-file-failure.ts"
import type { CheckAppend } from "./check-append.ts"
import type { CheckContext } from "./check-context.ts"
import { type EntryResult, ranEntry } from "./check-entry.ts"
import { type EntryPlace, skippedEntry } from "./check-entry-record.ts"

/** What a check's run gave: its outcome, its records, a failed publish. */
export interface RanCheck {
  readonly outcome: CheckOutcome
  readonly entries: ReadonlyArray<CheckCommandRecorded>
  readonly unpublished: Option.Option<StateFileFailed>
}

/** The entries run so far, and whether the rest are skipped. */
interface RunSoFar {
  readonly results: ReadonlyArray<EntryResult>
  readonly stopped: boolean
}

/** The directory every check's own directory is made in. */
export const checksDirectoryOf = (stateDir: string): string =>
  `${stateDir}/checks`

/** Check `opId`'s own directory: `<state>/checks/<opId>`. */
export const checkDirectoryOf = (stateDir: string, opId: string): string =>
  `${checksDirectoryOf(stateDir)}/${opId}`

/** Runs `intended` in `session`'s worktree (see the module comment). */
export const ranCheck = (
  context: CheckContext,
  append: CheckAppend,
  session: OpenSession,
  intended: CheckIntended,
) =>
  Effect.gen(function* () {
    const { stateDir } = context.settings
    const directory = checkDirectoryOf(stateDir, intended.opId)
    const place: EntryPlace = {
      intended,
      treeDirectory: `${directory}/tree`,
      checkDirectory: directory,
      env: checkEnvironment(
        context.capabilities.parentEnvironment,
        `${directory}/tmp`,
      ),
    }
    const exported = yield* Effect.result(exportedInto(context, session, place))
    return yield* Result.match(exported, {
      onFailure: (failed) => notExported(context, failed.reason),
      onSuccess: () => entriesRan(context, append, place),
    })
  })

/**
 * The check's directories made, `<state>/checks` first when missing, then
 * `<dir>`, its `tmp` and its `tree`, and the tree exported into
 * `<dir>/tree/`. The `tree` directory is made here, not by git, so an
 * empty tree, for which `checkout-index` writes nothing, still gives the
 * entries their working directory.
 */
const exportedInto = (
  context: CheckContext,
  session: OpenSession,
  place: EntryPlace,
) =>
  Effect.gen(function* () {
    const { checkFiles, exportTree } = context.capabilities
    const root = checksDirectoryOf(context.settings.stateDir)
    if (!(yield* checkFiles.present(root)))
      yield* checkFiles.makeDirectory(root)
    yield* checkFiles.makeDirectory(place.checkDirectory)
    yield* checkFiles.makeDirectory(`${place.checkDirectory}/tmp`)
    yield* checkFiles.makeDirectory(place.treeDirectory)
    yield* exportTree(
      session.opened.worktree,
      place.intended.tree,
      `${place.treeDirectory}/`,
    )
  })

/** An export that failed: its reason on stderr, and nothing run. */
const notExported = (context: CheckContext, reason: string) =>
  Effect.as(context.capabilities.warn(`check export failed: ${reason}`), {
    outcome: new NotRun({ reason: CheckNotRunReasons.ExportFailed }),
    entries: Arr.empty(),
    unpublished: Option.none(),
  } satisfies RanCheck)

/** Every entry in order, then the outcome from their endings. */
const entriesRan = (
  context: CheckContext,
  append: CheckAppend,
  place: EntryPlace,
) =>
  Effect.map(
    Effect.reduce(
      plannedEntries(place.intended),
      (): RunSoFar => ({ results: Arr.empty(), stopped: false }),
      nextEntry(context, append, place),
    ),
    (soFar): RanCheck => ranFrom(place.intended, soFar.results),
  )

/** The next entry: skipped once the rest are, else run. */
const nextEntry =
  (context: CheckContext, append: CheckAppend, place: EntryPlace) =>
  (soFar: RunSoFar, entry: PlannedEntry) =>
    Effect.map(
      soFar.stopped
        ? skippedRecorded(append, place, entry)
        : ranEntry(context, append, place, entry),
      (result): RunSoFar => ({
        results: Arr.append(soFar.results, result),
        stopped: soFar.stopped || stopsAfter(result, entry),
      }),
    )

/** A skipped entry, its record appended; nothing published. */
const skippedRecorded = (
  append: CheckAppend,
  place: EntryPlace,
  entry: PlannedEntry,
) => {
  const recorded = skippedEntry(place, entry)
  return Effect.as(append([recorded]), {
    recorded,
    unpublished: Option.none(),
  } satisfies EntryResult)
}

/** Whether an entry's result skips the rest. */
const stopsAfter = (result: EntryResult, entry: PlannedEntry): boolean =>
  Option.isSome(result.unpublished) ||
  stopsTheRest(result.recorded.ending, entry.stopOnFailure)

/**
 * The run's outcome and records: `NotRun(OutputUnpublished)` when an
 * output was not published, else the outcome of the endings.
 */
const ranFrom = (
  intended: CheckIntended,
  results: ReadonlyArray<EntryResult>,
): RanCheck => {
  const entries = Arr.map(results, recordOf)
  const unpublished = Arr.head(Arr.getSomes(Arr.map(results, failedPublish)))
  return {
    outcome: Option.isSome(unpublished)
      ? new NotRun({ reason: CheckNotRunReasons.OutputUnpublished })
      : checkOutcome(endingsOf(intended, Arr.map(entries, endingOf))),
    entries,
    unpublished,
  }
}

/** The endings split into setup's, when configured, and the commands'. */
const endingsOf = (
  intended: CheckIntended,
  endings: ReadonlyArray<CheckEnding>,
) =>
  Option.isSome(intended.setup)
    ? { setup: Arr.head(endings), commands: Arr.drop(endings, 1) }
    : { setup: Option.none(), commands: endings }

/** An entry result's record. */
const recordOf = (result: EntryResult): CheckCommandRecorded => result.recorded

/** An entry result's failed publication, if any. */
const failedPublish = (result: EntryResult) => result.unpublished

/** A record's ending. */
const endingOf = (record: CheckCommandRecorded): CheckEnding => record.ending
