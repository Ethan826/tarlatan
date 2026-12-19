// The parser's `--follow` (dogfood-19 owner rulings 1 and 2; finding F6):
// accepted before and after the other flags of `implement`, `review`,
// `correct` and `task review`, and for `task review` before, between and
// after its `--include <file>` pairs, the task file still the first word
// that is no flag and no flag's value; the parsed command carries
// `follow`, true with the flag and false without it; given twice it is a
// usage error, as a repeated `--waive` is; on any other command it is a
// usage error. The usage text names it for the four commands.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Predicate, Result } from "effect"
import {
  type CliCommand,
  parseArguments,
  RunCorrect,
  RunImplement,
  RunReview,
  RunTaskReview,
  usage,
} from "../../src/facade/cli-arguments.ts"
import { config, refused } from "./cli-fixtures.ts"

const parsed = (words: ReadonlyArray<string>) =>
  Result.getOrUndefined(parseArguments([...config, ...words]))?.command

/** Asserts that each of `spellings` parses as `expected`. */
const parsesAs = (
  expected: CliCommand,
  spellings: ReadonlyArray<ReadonlyArray<string>>,
) => {
  expect(Arr.map(spellings, parsed)).toEqual(Arr.map(spellings, () => expected))
}

const refusedWords = (...words: ReadonlyArray<string>) => {
  refused(...config, ...words)
}

const findings = ["--findings", "/f.md"]
const includes = ["--include", "/a.md", "--include", "/b.md"]
const task = ["task", "review"]

/** `task review /t.md` with both includes and `follow`. */
const withIncludes = (follow: boolean) =>
  new RunTaskReview({
    taskFile: "/t.md",
    includes: ["/a.md", "/b.md"],
    follow,
  })

/** The include pairs with `--follow` between them. */
const followBetween = ["--include", "/a.md", "--follow", "--include", "/b.md"]

describe("--follow on the launches", () => {
  it("is read before and after implement's --waive", () => {
    parsesAs(new RunImplement({ waive: true, follow: true }), [
      ["implement", "--follow", "--waive"],
      ["implement", "--waive", "--follow"],
    ])
    parsesAs(new RunImplement({ waive: false, follow: true }), [
      ["implement", "--follow"],
    ])
  })

  it("is read in every position among review's flags", () => {
    parsesAs(new RunReview({ waive: true, attest: true, follow: true }), [
      ["review", "--follow", "--waive", "--attest"],
      ["review", "--waive", "--follow", "--attest"],
      ["review", "--waive", "--attest", "--follow"],
    ])
  })

  it("is read before, between and after correct's flags", () => {
    const expected = new RunCorrect({
      findingsFile: "/f.md",
      waive: false,
      attest: true,
      follow: true,
    })
    parsesAs(expected, [
      ["correct", "--follow", ...findings, "--attest"],
      ["correct", ...findings, "--follow", "--attest"],
      ["correct", ...findings, "--attest", "--follow"],
    ])
  })

  it("is a usage error when given twice", () => {
    refusedWords("implement", "--follow", "--follow")
    refusedWords("review", "--follow", "--attest", "--follow")
    refusedWords("correct", "--follow", ...findings, "--follow")
  })
})

describe("--follow on task review", () => {
  it("is read before, between and after the include pairs", () => {
    parsesAs(withIncludes(true), [
      [...task, "--follow", "/t.md", ...includes],
      [...task, "/t.md", "--follow", ...includes],
      [...task, "/t.md", ...followBetween],
      [...task, "/t.md", ...includes, "--follow"],
    ])
    parsesAs(withIncludes(false), [[...task, "/t.md", ...includes]])
  })

  it("keeps the task file the first word that is no flag", () => {
    const expected = new RunTaskReview({
      taskFile: "/t.md",
      includes: [],
      follow: true,
    })
    parsesAs(expected, [[...task, "--follow", "/t.md"]])
    refusedWords(...task, "--follow")
    refusedWords(...task, "--follow", "--include", "/a.md")
  })

  // Finding F4 of review mxaktamk-op9wq8: an include pair, or `--follow`,
  // may come before the task file; a parser that requires the task file
  // first once `--follow` is taken out refuses these.
  it("finds the task file after include pairs and --follow", () => {
    const includeA = ["--include", "/a.md"]
    const includeB = ["--include", "/b.md"]
    parsesAs(withIncludes(true), [
      [...task, ...includeA, "--follow", "/t.md", ...includeB],
      [...task, ...includes, "--follow", "/t.md"],
      [...task, "--follow", ...includes, "/t.md"],
    ])
    parsesAs(withIncludes(false), [[...task, ...includes, "/t.md"]])
    const onlyA = new RunTaskReview({
      taskFile: "/t.md",
      includes: ["/a.md"],
      follow: true,
    })
    parsesAs(onlyA, [[...task, ...includeA, "--follow", "/t.md"]])
    refusedWords(...task, ...includes, "--follow", "/t.md", "/u.md")
    refusedWords(...task, "--include", "/a.md", "--json", "/t.md")
  })

  it("is an include's file when it is that include's value, as today", () => {
    const expected = new RunTaskReview({
      taskFile: "/t.md",
      includes: ["--follow"],
      follow: false,
    })
    parsesAs(expected, [[...task, "/t.md", "--include", "--follow"]])
  })

  it("is a usage error when given twice", () => {
    refusedWords(...task, "--follow", "/t.md", "--follow")
    refusedWords(...task, "/t.md", "--follow", ...includes, "--follow")
  })
})

describe("--follow on a command that launches nothing", () => {
  it("is a usage error", () => {
    const rulingAdd = ["task", "ruling", "add", "--task", "/t.md"]
    refusedWords("status", "--follow")
    refusedWords("next", "--follow")
    refusedWords("retry", "--note", "again", "--attest", "--follow")
    refusedWords("back-up", "open", "--note", "back", "--attest", "--follow")
    refusedWords("step-ended", "op-1", "--grant", "g-1", "--follow")
    refusedWords("task", "status", "/t.md", "--follow")
    refusedWords(...rulingAdd, "--text", "R.", "--follow")
  })

  it("refuses only for --follow: each parses without it", () => {
    const rulingAdd = ["task", "ruling", "add", "--task", "/t.md"]
    const accepted = [
      ["status"],
      ["next"],
      ["retry", "--note", "again", "--attest"],
      ["back-up", "open", "--note", "back", "--attest"],
      ["step-ended", "op-1", "--grant", "g-1"],
      ["task", "status", "/t.md"],
      [...rulingAdd, "--text", "R."],
    ]
    const commands = Arr.map(accepted, parsed)
    expect(Arr.every(commands, Predicate.isNotUndefined)).toBe(true)
  })
})

describe("usage", () => {
  // Dogfood-24 (owner rulings 4 and 7): `implement` and `correct` gain
  // `--client` and `--reason`, and `session open` its policy flags; the
  // `--follow` checks stay. Codex editing (review finding R6 of
  // 2026-12-08): either client may implement and correct.
  it("names --follow for each of the four launches", () => {
    expect(usage).toContain(
      "implement [--client claude|codex] [--reason <text>] [--waive] " +
        "[--follow]",
    )
    expect(usage).toContain(
      "review [--client claude|codex] [--scope whole|since-last] " +
        "[--reason <text>] [--waive] --attest [--follow]",
    )
    expect(usage).toContain(
      "session close --finished --attest [--without-gate] [--note <text>]",
    )
    expect(usage).toContain(
      "correct --findings <file> [--client claude|codex] " +
        "[--reason <text>] [--waive] --attest [--follow]",
    )
    expect(usage).toContain(
      "session open --tranche <id> --task <path> " +
        "[--implementer claude|codex] [--corrector claude|codex] " +
        "[--reviewer claude|codex] " +
        "[--first-reviewer claude|codex] [--between-reviewer claude|codex] " +
        "[--gate-reviewer claude|codex] [--between-scope whole|since-last]",
    )
    expect(usage).toContain(
      "task review [--client claude|codex] <task file> " +
        "[--include <file>]... [--follow]",
    )
  })
})
