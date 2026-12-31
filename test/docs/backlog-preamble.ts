// What the rules of `docs/backlog.md` and `CHANGELOG.md` share (dogfood-57
// ruling 5; R7 of review my9mbopf-a94yuh): the days and the train numbers,
// the rule against HTML comments, and the backlog's statement of the
// trains. The gate is strict: it reads the raw lines of both files, parses
// no Markdown, and accepts only the exact form they have now. A line that
// contains `<!--` is a problem, wherever it stands (R7 (1)). Exactly one
// line of the backlog states the trains: it contains "current train is" or
// "T<number> closed", without regard to letter case or to the characters
// between the words that are neither letters nor digits. It stands before
// the first line that starts with "## ", starts with exactly "The current
// train is T<number>, and T<number> closed on <day>.", and states the
// trains once (R7 (2)). A <number> has at most four digits and no leading
// zero; a <day> is `YYYY-MM-DD` and one the calendar has. The fields
// decode with Schema. train-rules.ts and backlog-rules.ts use all of it.
// Nothing reads the clock.
import { Result, Schema } from "effect"

/** A day written `YYYY-MM-DD`. */
const dayPattern = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u

/** The months with 30 days. */
const shortMonths = [4, 6, 9, 11]

/** February's number, and its days in a common and a leap year. */
const february = { month: 2, common: 28, leap: 29 }

/** The days of a month in `shortMonths`, and of every other month. */
const monthDays = { short: 30, long: 31 }

/** The months of a year. */
const monthsInYear = 12

/** Whether `year` is a leap year of the Gregorian calendar. */
const isLeap = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

/** The days of `month` in `year`. */
const daysIn = (year: number, month: number): number => {
  if (month === february.month)
    return isLeap(year) ? february.leap : february.common
  return shortMonths.includes(month) ? monthDays.short : monthDays.long
}

/** Whether `text` is a day the calendar has, written `YYYY-MM-DD`. */
const isCalendarDay = (text: string): boolean => {
  const groups = dayPattern.exec(text)?.groups
  if (groups === undefined) return false
  const year = Number(groups.year)
  const month = Number(groups.month)
  const day = Number(groups.day)
  const inYear = month >= 1 && month <= monthsInYear
  return inYear && day >= 1 && day <= daysIn(year, month)
}

/** A day the calendar has, written `YYYY-MM-DD`. */
export const Day = Schema.String.check(Schema.makeFilter(isCalendarDay))

/** A train's number: at most four digits, and no leading zero. */
export const TrainNumber = Schema.String.check(
  Schema.isPattern(/^[1-9]\d{0,3}$/u),
)

/** A train named by its number, and the day it closed. */
export interface Closed {
  readonly train: number
  readonly day: string
}

/** The backlog's current train and its last closed train. */
export interface TrainState {
  readonly current: number
  readonly closed: Closed
}

/** A position in a file: its 1-based line number, for problems. */
export const lineName = (index: number): string => `line ${String(index + 1)}`

/** What opens an HTML comment, which could hide text from a reader. */
const commentOpen = "<!--"

/** The problems of the lines of `file`, named `name`, that open a comment. */
export const commentProblems = (
  name: string,
  file: string,
): ReadonlyArray<string> =>
  file
    .split("\n")
    .flatMap((line, index) =>
      line.includes(commentOpen)
        ? [`${name} ${lineName(index)}: an HTML comment`]
        : [],
    )

/** Characters between words that are neither letters nor digits. */
const gap = "[^\\p{L}\\p{N}]*"

/** What marks a line that states the trains, in any letter case. */
const statementMark = new RegExp(
  `current${gap}train${gap}is|t\\d+${gap}closed`,
  "iu",
)

/** The exact start of the statement of the trains, its fields loose. */
const statementForm = new RegExp(
  "^The current train is T(?<current>[^,\\s]+), and T(?<closed>\\S+) " +
    "closed on (?<day>\\S+?)\\.(?<rest>\\s.*)?$",
  "u",
)

/** The statement's fields, decoded. */
const Statement = Schema.Struct({
  current: TrainNumber,
  closed: TrainNumber,
  day: Day,
})

/** What a line starts with that opens a section after the preamble. */
const sectionStart = "## "

/**
 * The backlog's trains, or the problems of its statement of them (see the
 * module comment).
 */
export const trainStateOf = (
  backlog: string,
): Result.Result<TrainState, ReadonlyArray<string>> => {
  const lines = backlog.split("\n")
  const marked = lines.flatMap((line, index) =>
    statementMark.test(line) ? [index] : [],
  )
  const [only] = marked
  if (marked.length !== 1 || only === undefined)
    return Result.fail([statementCount(marked.length)])
  const firstSection = lines.findIndex((line) => line.startsWith(sectionStart))
  if (firstSection >= 0 && only > firstSection)
    return Result.fail([`${lineName(only)}: states the trains after "## "`])
  return statementAt(lines[only] ?? "", lineName(only))
}

/** The problem of a backlog that states the trains `count` times. */
const statementCount = (count: number): string =>
  `the backlog states the trains on ${String(count)} lines, not one`

/** The trains that the line `at`, `line`, states, or its problem. */
const statementAt = (
  line: string,
  at: string,
): Result.Result<TrainState, ReadonlyArray<string>> => {
  const groups = statementForm.exec(line)?.groups
  if (groups === undefined) return Result.fail([`${at}: ${misstated}`])
  if (statementMark.test(groups.rest ?? ""))
    return Result.fail([`${at}: states the trains twice`])
  return Schema.decodeUnknownResult(Statement)(groups).pipe(
    Result.mapError((issue) => [`${at}: ${String(issue)}`]),
    Result.map((fields) => ({
      current: Number(fields.current),
      closed: { train: Number(fields.closed), day: fields.day },
    })),
  )
}

/** The problem of a statement that does not start with the exact form. */
const misstated =
  'does not start with "The current train is T<number>, and ' +
  'T<number> closed on <day>."'
