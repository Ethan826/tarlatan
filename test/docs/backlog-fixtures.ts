// The short texts that backlog.test.ts builds its counterexamples from
// (dogfood-57 facts 5 and 6; R7 of review my9mbopf-a94yuh): a backlog with
// a preamble and a Queue, a changelog of trains' closing lists, and the
// reviews' cases. Apart so the test stays short.

/** The preamble's line: current train `now`, train `last` closed on `day`. */
export const preamble = (now: number, last: number, day: string) =>
  `The current train is T${String(now)}, and T${String(last)} ` +
  `closed on ${day}. The coordinator updates this line.`

/** The line of a valid row `n`, expiring on `expires`. */
export const row = (n: number, expires = "2027-01-26") =>
  `| Q${String(n)} | Item | fix | test | 2026-12-29 | ${expires} |`

/** `count` valid rows. */
export const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => row(index + 1))

/** The Queue's header and delimiter lines. */
const header = [
  "| Id | Item | Class | Origin | Entered | Expires |",
  "|---|---|---|---|---|---|",
]

/** The preamble of train 3, train 2 having closed on 2026-12-28. */
export const third = preamble(3, 2, "2026-12-28")

/** A backlog whose Queue holds `lines` after the header. */
export const backlog = (lines: ReadonlyArray<string>, train = third) =>
  [
    "# Backlog",
    "",
    train,
    "",
    "## Queue",
    "",
    ...header,
    ...lines,
    "",
    "## Someday",
    "",
  ].join("\n")

/** A backlog of train 4, train 3 having closed on 2027-01-05. */
export const fourth = backlog([], preamble(4, 3, "2027-01-05"))

/** A backlog with no Queue table. */
export const tableless = backlog([]).replace(header.join("\n"), "None.")

/** A train's closing list, with `items`, under a release heading. */
export const closing = (
  train: number,
  day: string,
  items: ReadonlyArray<string>,
) => [
  `## 0.3.${String(train)} (${day})`,
  "",
  `Train ${String(train)} closed on ${day}:`,
  "",
  ...items.map((item) => `- ${item}`),
  "",
]

/** A changelog of `lists`, newest first. */
export const changelog = (...lists: ReadonlyArray<ReadonlyArray<string>>) =>
  ["# Changelog", "", ...lists.flat()].join("\n")

/** The docket's item. */
export const docket = "Decision docket: the owner ruled."

/** Train 2 with the docket's item. */
export const train2 = closing(2, "2026-12-28", ["Switched.", docket])

/** Train 1, which needs no docket's item. */
export const train1 = closing(1, "2026-12-26", ["Switched."])

/** Train 3 with the docket's item. */
export const train3 = closing(3, "2027-01-05", [docket])

/** The problem of a list from train 2 on with `count` docket's items. */
export const noDocket = (train: number, count = 0) =>
  `train ${String(train)}'s closing list has ${String(count)} ` +
  `"Decision docket:" items, not one`

/** The problem of a preamble and a changelog that disagree. */
export const apart = (closed: string, latest: string) =>
  `the preamble's ${closed}; the changelog's latest list is ${latest}`

/**
 * Review my9mbopf-a94yuh F1: train 2's list with one item that opens with a
 * thematic break and has the docket's words on a later line of the item, in
 * an indented code fence (review my9nkxnz-4iazgw F1).
 */
export const fencedDocket = closing(2, "2026-12-28", [
  "***\n  ```\n  Decision docket: example only\n  ```",
])

/** A valid row 1 with `from` replaced by `to`. */
const rewritten = (from: string, to: string) => row(1).replace(from, to)

/**
 * Rows that fail alone, each with one problem: no expiry, one it cannot
 * read, an expiry before the last train closed, a day the calendar lacks
 * in either date, a cell not padded by one space on each side, an empty
 * cell, a backslash, and an id with a leading zero.
 */
export const badRows = [
  row(1, ""),
  row(1, "someday"),
  row(1, "2026-12-01"),
  row(1, "2027-02-29"),
  rewritten("2026-12-29", "2026-11-31"),
  rewritten("| Item |", "|Item |"),
  rewritten("| Item |", "|  Item |"),
  rewritten("| Item |", "| |"),
  rewritten("| Item |", "| It\\em |"),
  rewritten("| Q1 |", "| Q01 |"),
]

/** Rows that pass alone: "spine", the day after the close, a leap day. */
export const goodRows = [
  row(1, "spine"),
  row(1, "2026-12-29"),
  row(1, "2028-02-29"),
]

/** Backlogs that do not state the trains once, before "## ", exactly. */
export const misstated = [
  backlog([], "No trains here."),
  // Review my9mbopf-a94yuh F4: a malformed second statement.
  backlog([], `${third}\nThe current train is T4, and T3 closed on BOGUS.`),
  backlog([], `${third}\n\nThe CURRENT -- train is unknown.`),
  `${backlog([], "No trains here.")}\n${third}\n`,
  backlog([], "The current train is T3 and T2 closed on 2026-12-28."),
  backlog([], "the current train is T3, and T2 closed on 2026-12-28."),
  backlog([], preamble(3, 2, "2026-02-30")),
  backlog([], preamble(3, 2, "2026-12-28").replace("T2", "T02")),
  // Review my9mbopf-a94yuh F5: a closed train of more than four digits.
  backlog([], preamble(3, 4294967297, "2026-12-28")),
  backlog([], `${third} Then T4 closed.`),
  backlog([], `<!-- ${third} -->`),
]

/** Leads of train 2's list that are not exactly the form. */
export const misled = [
  "Train 2 closed on 2026-12-28",
  // Review my9mbopf-a94yuh F3: emphasis around the number, no colon.
  "Train **2** closed on 2026-12-28",
  "train 2 closed on 2026-12-28:",
  "Train 2 closed on 2026-12-32:",
  "Train 02 closed on 2026-12-28:",
]

/** The Queue of review my9mbopf-a94yuh F2, its empty table in a comment. */
export const commented = backlog([]).replace(
  header.join("\n"),
  ["<!--", ...header, "-->"].join("\n"),
)

/** Review my9mbopf-a94yuh F2: a header of five cells, the first `Id\|Item`. */
export const fiveHeader = backlog([]).replace(
  header.join("\n"),
  "| Id\\|Item | Class | Origin | Entered | Expires |\n|---|---|---|---|---|",
)
