// A `ps` start time rendered in UTC (`TZ=UTC0`, dogfood-21 owner rulings 1
// and 2), read as whole epoch seconds by its fields alone: the weekday, the
// month, the day, the time and the year of the fixed `lstart` layout
// `Www Mmm dd hh:mm:ss yyyy`. Nothing here reads a time zone, so the zone
// of tarlatan, of the launcher or of the machine never changes the result.
// A text that is not a valid calendar time (a 31st of November, an hour of
// 24, a weekday that does not fall on the date) does not decode: the parts
// are built into a UTC date and read back, and any part that rolled over
// refuses the text.
import { Array as Arr, DateTime, Option, Result, String } from "effect"
import type {
  EpochSeconds,
  GroupedProcess,
  TimedProcess,
} from "../domain/launcher.ts"
import {
  ProcessListingUndecodable,
  type ProcessRow,
} from "../domain/process.ts"
import { decodePs, startTimeOf } from "./ps.ts"

/** The weekdays as `lstart` abbreviates them, from Sunday (0). */
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

/** The months as `lstart` abbreviates them, from January. */
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

/** The layout, with a group for each field; the day may be space-padded. */
const lstartPattern = new RegExp(
  String.ReducerConcat.combineAll([
    globalThis.String.raw`^(?<weekday>[A-Z][a-z]{2}) (?<month>[A-Z][a-z]{2}) `,
    globalThis.String.raw`(?<day>[ \d]\d) (?<hour>\d{2}):(?<minute>\d{2}):`,
    globalThis.String.raw`(?<second>\d{2}) (?<year>\d{4})$`,
  ]),
)

/** The calendar parts of a text, with the weekday it names. */
interface LstartParts {
  readonly weekDay: number
  readonly year: number
  readonly month: number
  readonly day: number
  readonly hour: number
  readonly minute: number
  readonly second: number
}

/**
 * The epoch seconds of a UTC `lstart` text, or none when the text is not
 * in the layout or is no valid calendar time.
 */
export const utcEpochSeconds = (text: string): Option.Option<EpochSeconds> =>
  Option.flatMap(
    Option.flatMap(String.match(lstartPattern)(text), partsOfMatch),
    secondsOfParts,
  )

/**
 * The start of `pid` in a UTC listing as epoch seconds, or none when the
 * listing does not decode, does not list `pid`, or lists a start that does
 * not decode (dogfood-21 owner ruling 3).
 */
export const utcStartOf = (
  listing: string,
  pid: number,
): Option.Option<EpochSeconds> =>
  Option.flatMap(startTimeOf(listing, pid), utcEpochSeconds)

/**
 * A UTC listing as its processes with their starts in epoch seconds, in
 * listing order. Fails as `decodePs` does, and also when any row's start
 * does not decode, naming that row's start.
 */
export const decodeUtcPs = (
  listing: string,
): Result.Result<ReadonlyArray<TimedProcess>, ProcessListingUndecodable> =>
  Result.flatMap(decodePs(listing), (rows) =>
    Result.all(Arr.map(rows, timedRow)),
  )

/**
 * A UTC listing as its processes with their groups and their starts in
 * epoch seconds, in listing order, for a check's liveness (dogfood-26
 * ruling 5). Fails as {@link decodeUtcPs} does.
 */
export const decodeUtcGroupPs = (
  listing: string,
): Result.Result<ReadonlyArray<GroupedProcess>, ProcessListingUndecodable> =>
  Result.flatMap(decodePs(listing), (rows) =>
    Result.all(Arr.map(rows, groupedRow)),
  )

/** One row with its group and its start, or the failure naming it. */
const groupedRow = (
  row: ProcessRow,
): Result.Result<GroupedProcess, ProcessListingUndecodable> =>
  Result.map(timedRow(row), (timed) => ({ ...timed, pgid: row.pgid }))

/** One row with its start in epoch seconds, or the failure naming it. */
const timedRow = (
  row: ProcessRow,
): Result.Result<TimedProcess, ProcessListingUndecodable> =>
  Result.fromOption(
    Option.map(utcEpochSeconds(row.startedAt), (startedAt) => ({
      pid: row.pid,
      state: row.state,
      startedAt,
    })),
    () => undecodableStart(row),
  )

/** The failure for a row whose start does not decode. */
const undecodableStart = (row: ProcessRow) =>
  new ProcessListingUndecodable({
    reason: `undecodable UTC start: ${row.startedAt}`,
  })

/** The parts a match names, or none when a name is not in its list. */
const partsOfMatch = (match: RegExpMatchArray): Option.Option<LstartParts> =>
  Option.flatMap(Option.fromNullishOr(match.groups), (groups) =>
    Option.all({
      weekDay: indexIn(weekdays, groups.weekday),
      month: Option.map(indexIn(months, groups.month), oneBased),
      day: wholeNumber(groups.day),
      hour: wholeNumber(groups.hour),
      minute: wholeNumber(groups.minute),
      second: wholeNumber(groups.second),
      year: wholeNumber(groups.year),
    }),
  )

/** The position of `name` in `names`, or none. */
const indexIn = (
  names: ReadonlyArray<string>,
  name: string | undefined,
): Option.Option<number> =>
  Option.flatMap(Option.fromNullishOr(name), (found) =>
    Arr.findFirstIndex(names, (each) => each === found),
  )

/** A month's position counted from 1, as `DateTime` parts count it. */
const oneBased = (index: number) => index + 1

/** The decimal digits of a field, a leading space allowed, as a number. */
const wholeNumber = (digits: string | undefined): Option.Option<number> =>
  Option.map(Option.fromNullishOr(digits), (text) =>
    globalThis.Number(String.trim(text)),
  )

/**
 * The epoch seconds of `parts` built as a UTC date, or none when any part,
 * the weekday included, differs once read back: a date or a time that
 * rolled over.
 */
const secondsOfParts = (parts: LstartParts): Option.Option<EpochSeconds> =>
  Option.flatMap(
    DateTime.make({
      year: parts.year,
      month: parts.month,
      day: parts.day,
      hour: parts.hour,
      minute: parts.minute,
      second: parts.second,
      millisecond: 0,
    }),
    (made) =>
      sameParts(parts, DateTime.toPartsUtc(made))
        ? Option.some(DateTime.toEpochSeconds(made))
        : Option.none(),
  )

/** Whether a date read back holds exactly the parts it was built from. */
const sameParts = (
  parts: LstartParts,
  readBack: DateTime.DateTime.PartsWithWeekday,
): boolean =>
  parts.year === readBack.year &&
  parts.month === readBack.month &&
  parts.day === readBack.day &&
  parts.hour === readBack.hour &&
  parts.minute === readBack.minute &&
  parts.second === readBack.second &&
  parts.weekDay === readBack.weekDay
