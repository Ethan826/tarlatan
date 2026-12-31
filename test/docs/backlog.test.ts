// The rules of `docs/backlog.md` and `CHANGELOG.md` (dogfood-57 rulings 4
// and 5, facts 5 to 7; Q5; R7 of review my9mbopf-a94yuh), each
// counterexample a short text built in backlog-fixtures.ts. The gate reads
// raw lines and accepts only the exact form the two files have now:
// backlog-rules.ts reads the Queue, train-rules.ts the closing lists, and
// backlog-preamble.ts the backlog's statement of the trains and the HTML
// comments; each module's comment gives its rules. Every rule has a
// counterexample here, the reviews' cases among them: an unreadable row
// skipped; a missing table taken for an empty one; a table in a comment;
// the docket's words in another train's list or in a code fence; only the
// latest list checked; any matching list accepted; the numbers compared
// and not the days; a malformed lead or statement passed over; a range
// built from a number in the text. The Queue passes with 20 rows, "spine",
// and no rows, since "Parallel tranches" foresees an empty Queue; train 1
// passes without the docket's item. The repository's own two files pass.
import { describe, expect, it } from "@effect/vitest"
import { readFileSync } from "node:fs"
import {
  apart,
  backlog,
  badRows,
  changelog,
  closing,
  commented,
  docket,
  fencedDocket,
  fiveHeader,
  fourth,
  goodRows,
  misled,
  misstated,
  noDocket,
  preamble,
  row,
  rows,
  tableless,
  third,
  train1,
  train2,
  train3,
} from "./backlog-fixtures.ts"
import { queueCap, queueProblems } from "./backlog-rules.ts"
import { trainProblems } from "./train-rules.ts"

// vitest runs from the repository root; no @types/node is installed.
declare const process: { cwd: () => string }

/** A problem about `line` of a file, whatever its words. */
const about = (line: string): unknown => expect.stringContaining(`${line}: `)

/** The problems of a backlog whose Queue holds `lines`. */
const queue = (lines: ReadonlyArray<string>) => queueProblems(backlog(lines))

/** The problems of train 3's backlog and a changelog of `lists`. */
const trains = (...lists: ReadonlyArray<ReadonlyArray<string>>) =>
  trainProblems(backlog([]), changelog(...lists))

/** The valid changelog of trains 2 and 1. */
const lists = changelog(train2, train1)

/** The disagreement of train 3's backlog with a changelog up to train 1. */
const behind = apart("T2 closed on 2026-12-28", "train 1, closed on 2026-12-26")

describe("the Queue (fact 5)", () => {
  it("passes with 20 rows, no rows, and each good row", () => {
    expect(queue(rows(queueCap))).toEqual([])
    expect(queue([])).toEqual([])
    for (const each of goodRows) expect(queue([each])).toEqual([])
  })

  it("fails with 21 rows", () => {
    const over = ["the Queue has 21 rows, over 20"]
    expect(queue(rows(queueCap + 1))).toEqual(over)
  })

  it("fails on each bad row (R7 (3))", () => {
    for (const each of badRows) expect(queue([each])).toEqual([about("line 9")])
    expect(queue([row(1, "2026-12-28")])).toEqual([
      "line 9: expires on 2026-12-28, not after the last train closed",
    ])
  })

  it("fails on a cell too many or too few, those left all valid", () => {
    expect(queue([`${row(1)} more |`])).toEqual(["line 9: 7 cells, not 6"])
    const fewer = row(1).replace(" fix |", "")
    expect(queue([fewer])).toContain("line 9: 5 cells, not 6")
  })

  it("fails on a repeated id", () => {
    expect(queue([row(1), row(2), row(1)])).toEqual([
      "line 11: the id Q1 occurs twice",
    ])
  })

  it("fails on a line with a | outside the table, or a bare row in it", () => {
    // Review my9kjgqb-l9h6k6 F2: a blank line, then a row with no outer
    // pipes and an expired date, after 20 rows.
    const bare = "Q21 | Item | fix | test | 2026-12-29 | 2026-12-01"
    expect(queue([...rows(queueCap), "", bare])).toEqual([
      "line 30: a row outside the Queue's table",
    ])
    expect(queue([row(1), "", "See a | b."])).toEqual([
      "line 11: a row outside the Queue's table",
    ])
    const inside = bare.replace("2026-12-01", "2027-01-26")
    expect(queue([...rows(queueCap), inside])).toEqual([
      "the Queue has 21 rows, over 20",
      "line 29: not a row of the Queue",
    ])
  })

  it("fails on no table, or one not exactly the Queue's (R7 (3))", () => {
    const noHeader = ["line 7: not the Queue's header"]
    expect(queueProblems(tableless)).toEqual(noHeader)
    const aligned = backlog([]).replace("|---|---|", "|:--|---|")
    const unaligned = ["line 8: not the Queue's separator"]
    expect(queueProblems(aligned)).toEqual(unaligned)
    // Review my9mbopf-a94yuh F2: the table in a comment, and five columns.
    expect(queueProblems(commented)).toEqual([
      "the backlog line 7: an HTML comment",
      ...noHeader,
    ])
    expect(queueProblems(fiveHeader)).toEqual(noHeader)
    const empty = backlog([]).replace(/\| Id[\s\S]*?---\|\n/u, "")
    expect(queueProblems(empty)).toEqual(["the Queue has no table"])
    const twice = `${backlog([])}\n## Queue\n`
    expect(queueProblems(twice)).toEqual(["the backlog has 2 Queue headings"])
  })
})

describe("the backlog's statement of the trains (R7 (1) and (2))", () => {
  it("fails unless one line before '## ' states them in the exact form", () => {
    for (const each of misstated) {
      expect(trainProblems(each, lists)).not.toEqual([])
      expect(queueProblems(each)).not.toEqual([])
    }
  })

  it("fails on an HTML comment anywhere in either file", () => {
    expect(trainProblems(backlog([]), `${lists}\n<!-- a note -->\n`)).toEqual([
      "the changelog line 16: an HTML comment",
    ])
    const hidden = backlog([], `<!--\n${third}\n-->`)
    expect(trainProblems(hidden, lists)).toEqual([
      "the backlog line 3: an HTML comment",
    ])
    // Other lines may start with <.
    const tagged = closing(2, "2026-12-28", [docket, "Runs `tl test`\n  <f>."])
    expect(trains(tagged, train1)).toEqual([])
  })
})

describe("the trains (fact 6)", () => {
  it("passes with train 1 alone lacking the docket's item", () => {
    expect(trains(train2, train1)).toEqual([])
  })

  it("fails when a list from train 2 on lacks one docket's item", () => {
    const lacking = closing(2, "2026-12-28", ["Switched."])
    const elsewhere = closing(1, "2026-12-26", [docket])
    expect(trains(lacking, elsewhere)).toEqual([noDocket(2)])
    expect(trainProblems(fourth, changelog(train3, lacking, train1))).toEqual([
      noDocket(2),
    ])
    const two = closing(2, "2026-12-28", [docket, docket])
    expect(trains(two, train1)).toEqual([noDocket(2, 2)])
    const bare = closing(2, "2026-12-28", ["Decision docket: "])
    expect(trains(bare, train1)).toEqual([noDocket(2)])
    // Review my9mbopf-a94yuh F1: the words in an indented code fence.
    expect(trains(fencedDocket, train1)).toEqual([noDocket(2)])
  })

  it("fails when only one of the two files moved on", () => {
    expect(trainProblems(fourth, lists)).toEqual([
      apart("T3 closed on 2027-01-05", "train 2, closed on 2026-12-28"),
    ])
    const ahead = apart(
      "T2 closed on 2026-12-28",
      "train 3, closed on 2027-01-05",
    )
    const after = "train 3 has a closing list, after T2"
    expect(trains(train3, train2, train1)).toEqual([ahead, after])
    expect(trains(train3, train2)).toEqual([
      ahead,
      "the changelog has no closing list before train 2",
      after,
    ])
  })

  it("fails on a lead not exactly the form (R7 (4))", () => {
    for (const lead of misled) {
      const led = train2.map((line) => (line.startsWith("Train") ? lead : line))
      expect(trains(led, train1)).toEqual([
        `the changelog line 5: "${lead}" is not a closing list's lead`,
        behind,
      ])
    }
  })

  it("fails on a lead not followed by one blank line and a list", () => {
    const unlisted =
      'the changelog line 5: "Train 2 closed on 2026-12-28:" ' +
      "is not followed by a list"
    const listless = [...closing(2, "2026-12-28", []), "Switched.", ""]
    expect(trains(listless, train1)).toEqual([unlisted, behind])
    const unspaced = train2.filter((_, index) => index !== 3)
    expect(trains(unspaced, train1)).toEqual([unlisted, behind])
    const strayed = closing(2, "2026-12-28", [docket, "x\nSwitched."])
    expect(trains(strayed, train1)).toEqual([
      "the changelog line 9: not a list's line",
      behind,
    ])
  })

  it("compares the lists that exist: a gap, a repeat (R7 (5))", () => {
    expect(trainProblems(fourth, changelog(train3, train1))).toEqual([
      "the changelog has no closing list between train 1 and train 3",
    ])
    expect(trains(train2, train2, train1)).toEqual([
      "train 2 has two closing lists",
    ])
    const far = backlog([], preamble(9999, 9998, "2026-12-28"))
    expect(trainProblems(far, lists)).toEqual([
      apart("T9998 closed on 2026-12-28", "train 2, closed on 2026-12-28"),
    ])
  })

  it("compares the days, and wants the train after the closed one", () => {
    const later = backlog([], preamble(3, 2, "2026-12-29"))
    expect(trainProblems(later, lists)).toEqual([
      apart("T2 closed on 2026-12-29", "train 2, closed on 2026-12-28"),
    ])
    const skipped = backlog([], preamble(5, 2, "2026-12-28"))
    expect(trainProblems(skipped, lists)).toEqual([
      "the current train is T5, not the one after T2",
    ])
  })
})

/** A file of the repository, as text. */
const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8")

describe("the repository's own files (fact 7)", () => {
  it("keep the rules of the Queue and of the trains", () => {
    const own = read("docs/backlog.md")
    expect(queueProblems(own)).toEqual([])
    expect(trainProblems(own, read("CHANGELOG.md"))).toEqual([])
  })
})
