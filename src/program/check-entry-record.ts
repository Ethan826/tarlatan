// Where a check's entries run and what each one's record holds
// (dogfood-26 rulings 2 and 4): the check's place, an entry's output paths
// in the check's directory and in the state directory, its duration in
// whole milliseconds, and its `CheckCommandRecorded`. Apart from
// check-entry.ts, which runs the entry.
import { Option, Schema, String as Str } from "effect"
import { type CheckEnding, Skipped } from "../domain/check-endings.ts"
import {
  CheckCommandRecorded,
  type CheckIntended,
} from "../domain/check-events.ts"
import type { Sha256 } from "../domain/session.ts"
import { type EndedRun, RunEnded } from "../domain/test-holder.ts"
import type { PlannedEntry } from "../features/check-plan.ts"

/**
 * Where a check's entries run: its intent, the exported tree they run in,
 * the directory the holder runs in, where outputs are written, and the
 * environment every entry gets.
 */
export interface EntryPlace {
  readonly intended: CheckIntended
  readonly treeDirectory: string
  readonly checkDirectory: string
  readonly env: Readonly<Record<string, string>>
}

/** An entry's published output: its state file and that file's SHA-256. */
export interface PublishedOutput {
  readonly path: string
  readonly digest: Sha256
}

/** The record of an entry that never ran: skipped, nothing published. */
export const skippedEntry = (place: EntryPlace, entry: PlannedEntry) =>
  recordedWith(place, entry, new Skipped(), 0, Option.none())

/** The path an entry's output is written at in the check's directory. */
export const outputPathOf = (place: EntryPlace, entry: PlannedEntry): string =>
  `${place.checkDirectory}/output-${String(entry.index)}`

/**
 * The path an entry's output is published at in the state directory:
 * `<sessionId>.<opId>.check.<index>.output`.
 */
export const publishedPathOf = (
  stateDirectory: string,
  place: EntryPlace,
  entry: PlannedEntry,
): string =>
  Str.ReducerConcat.combineAll([
    `${stateDirectory}/${place.intended.sessionId}.${place.intended.opId}`,
    `.check.${String(entry.index)}.output`,
  ])

/**
 * An entry's duration in whole ms, never negative: from its start to its
 * end's report for a reported end, else as measured around the run.
 */
export const durationOf = (ended: EndedRun, measured: number): number =>
  Math.max(0, Math.round(reportedMillis(ended, measured)))

/** An entry's record with its ending, duration and published output. */
export const recordedWith = (
  place: EntryPlace,
  entry: PlannedEntry,
  ending: CheckEnding,
  durationMs: number,
  output: Option.Option<PublishedOutput>,
) =>
  new CheckCommandRecorded({
    opId: place.intended.opId,
    index: entry.index,
    name: entry.name,
    argv: entry.argv,
    ending,
    durationMs,
    outputFile: Option.map(output, (published) => published.path),
    outputDigest: Option.map(output, (published) => published.digest),
  })

/** The run's own elapsed time for a reported end, else `measured`. */
const reportedMillis = (ended: EndedRun, measured: number): number =>
  Schema.is(RunEnded)(ended) ? ended.elapsedMillis : measured
