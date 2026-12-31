// The rules of the trains that `docs/backlog.md` and `CHANGELOG.md` keep
// together (dogfood-57 ruling 5, fact 6; R7 of review my9mbopf-a94yuh), as
// a function over text. The gate is strict: it reads the raw lines and
// parses no Markdown. The backlog states its trains once
// (backlog-preamble.ts). In the changelog, a line that contains "train
// <number> closed", without regard to letter case or to the characters
// between the words that are neither letters nor digits, is exactly
// "Train <number> closed on <day>:". One blank line and then a list follow
// it: the lines that start with "- " or with two spaces, up to the next
// blank line. In the list of every train from train 2 on, exactly one line
// that starts with "- " starts with "- Decision docket: " and has text
// after that. There is one closing list for each train from 1 to the
// backlog's closed train, and none for a later one: the lists that exist
// are compared, and no range is built from a number in the text. The list
// of the highest-numbered train names the same train and day as the
// backlog, and the current train is the one after it. A line with `<!--`
// in either file is a problem. The test can show only that a decision
// about the docket is on record, not that the coordinator presented the
// docket in time. backlog-rules.ts reads the Queue. Nothing reads the
// clock.
import { Array as Arr, Option, Order, Result, Schema } from "effect"
import {
  type Closed,
  commentProblems,
  Day,
  lineName,
  TrainNumber,
  type TrainState,
  trainStateOf,
} from "./backlog-preamble.ts"

/** The first train whose closing list must record the docket. */
const firstDocketTrain = 2

/** An item of the list that records the docket, with its text. */
const docketItem = /^- Decision docket: .*\S/u

/** What a line of a closing list starts with. */
const listStarts = ["- ", "  "]

/** A train's closing list: its train and day, and its lines. */
interface ClosingList extends Closed {
  readonly lines: ReadonlyArray<string>
}

/** Characters between words that are neither letters nor digits. */
const gap = "[^\\p{L}\\p{N}]*"

/** What marks a line that may lead a closing list, in any letter case. */
const leadMark = new RegExp(`train${gap}\\d+${gap}closed`, "iu")

/** A closing list's lead, its fields loose. */
const leadForm = /^Train (?<train>\S+) closed on (?<day>\S+):$/u

/** A lead's fields, decoded. */
const Lead = Schema.Struct({ train: TrainNumber, day: Day })

/** The problems of the trains in `backlog` and `changelog`. */
export const trainProblems = (
  backlog: string,
  changelog: string,
): ReadonlyArray<string> => {
  const lines = changelog.split("\n")
  const leads = lines.flatMap((line, index) =>
    leadMark.test(line) ? [index] : [],
  )
  const read = leads.map((index) => closingListAt(lines, index))
  const lists = Arr.getSuccesses(read)
  return [
    ...commentProblems("the backlog", backlog),
    ...commentProblems("the changelog", changelog),
    ...Arr.getFailures(read),
    ...lists.flatMap(docketProblems),
    ...Result.match(trainStateOf(backlog), {
      onFailure: (problems) => problems,
      onSuccess: (state) => [
        ...stateProblems(state, lists),
        ...coverageProblems(state.closed.train, lists),
      ],
    }),
  ]
}

/** The closing list that the line at `index` leads, or its problem. */
const closingListAt = (
  lines: ReadonlyArray<string>,
  index: number,
): Result.Result<ClosingList, string> => {
  const lead = lines[index] ?? ""
  const where = `the changelog ${lineName(index)}`
  const decoded = Schema.decodeUnknownOption(Lead)(leadForm.exec(lead)?.groups)
  if (Option.isNone(decoded))
    return Result.fail(`${where}: "${lead}" is not a closing list's lead`)
  const after = lines.slice(index + 2)
  const end = after.findIndex((line) => line.trim() === "")
  const list = end < 0 ? after : after.slice(0, end)
  if (lines[index + 1] !== "" || !(list[0] ?? "").startsWith("- "))
    return Result.fail(`${where}: "${lead}" is not followed by a list`)
  const stray = list.findIndex((line) => !isListLine(line))
  if (stray >= 0)
    return Result.fail(
      `the changelog ${lineName(index + 2 + stray)}: not a list's line`,
    )
  const { train, day } = decoded.value
  return Result.succeed({ train: Number(train), day, lines: list })
}

/** Whether a line belongs to a list: an item, or its continuation. */
const isListLine = (line: string): boolean =>
  listStarts.some((start) => line.startsWith(start))

/** The problem of a list from train 2 on without one docket's item. */
const docketProblems = (list: ClosingList): ReadonlyArray<string> => {
  const count = list.lines.filter((line) => docketItem.test(line)).length
  return list.train >= firstDocketTrain && count !== 1
    ? [
        `train ${String(list.train)}'s closing list has ${String(count)} ` +
          `"Decision docket:" items, not one`,
      ]
    : []
}

/** The preamble against the latest closing list. */
const stateProblems = (
  state: TrainState,
  lists: ReadonlyArray<ClosingList>,
): ReadonlyArray<string> => [
  ...(state.current === state.closed.train + 1 ? [] : [notNext(state)]),
  ...Option.match(Arr.last(sortedTrains(lists)), {
    onNone: () => ["the changelog has no train's closing list"],
    onSome: (train) => latestProblems(state.closed, lists, train),
  }),
]

/** The trains of `lists`, each once, in ascending order. */
const sortedTrains = (
  lists: ReadonlyArray<ClosingList>,
): ReadonlyArray<number> =>
  Arr.sort(Arr.dedupe(lists.map((list) => list.train)), Order.Number)

/** The problems of the latest list, `train`'s, against the backlog. */
const latestProblems = (
  closed: Closed,
  lists: ReadonlyArray<ClosingList>,
  train: number,
): ReadonlyArray<string> =>
  lists
    .filter((list) => list.train === train)
    .flatMap((list) => (agrees(closed, list) ? [] : [apart(closed, list)]))

/** Whether the preamble's closed train is the latest list's, day and all. */
const agrees = (closed: Closed, list: ClosingList): boolean =>
  closed.train === list.train && closed.day === list.day

/** The problem of a current train that is not the next one. */
const notNext = (state: TrainState): string =>
  `the current train is T${String(state.current)}, ` +
  `not the one after T${String(state.closed.train)}`

/** The problem of a preamble and a changelog that disagree. */
const apart = (closed: Closed, list: ClosingList): string =>
  `the preamble's T${String(closed.train)} closed on ` +
  `${closed.day}; the changelog's latest list is train ` +
  `${String(list.train)}, closed on ${list.day}`

/**
 * The problems of the trains' lists as they exist: a train with two lists,
 * a first list that is not train 1's, a gap between two neighbors, and a
 * list of a train after `closed`.
 */
const coverageProblems = (
  closed: number,
  lists: ReadonlyArray<ClosingList>,
): ReadonlyArray<string> => {
  const trains = sortedTrains(lists)
  const first = trains[0]
  return [
    ...trains.filter(isRepeatedIn(lists)).map(repeatedProblem),
    ...(first === undefined || first === 1 ? [] : [beforeProblem(first)]),
    ...Arr.zip(trains, trains.slice(1)).flatMap(gapProblems),
    ...trains.filter((train) => train > closed).map(afterProblem(closed)),
  ]
}

/** Whether `lists` hold two lists of `train`. */
const isRepeatedIn =
  (lists: ReadonlyArray<ClosingList>) =>
  (train: number): boolean =>
    lists.filter((list) => list.train === train).length > 1

/** The problem of a train with a second closing list. */
const repeatedProblem = (train: number): string =>
  `train ${String(train)} has two closing lists`

/** The problem of a first list that is not train 1's. */
const beforeProblem = (first: number): string =>
  `the changelog has no closing list before train ${String(first)}`

/** The problem of two neighboring lists with a train between them. */
const gapProblems = ([earlier, later]: readonly [number, number]) =>
  later === earlier + 1
    ? []
    : [
        `the changelog has no closing list between train ` +
          `${String(earlier)} and train ${String(later)}`,
      ]

/** The problem of a list of a train after `closed`. */
const afterProblem =
  (closed: number) =>
  (train: number): string =>
    `train ${String(train)} has a closing list, after T${String(closed)}`
