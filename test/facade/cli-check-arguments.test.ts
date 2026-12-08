// The parsers of `tl check [--again] [--follow]` and `tl check waive --note
// <reason>` (dogfood-26 rulings 3, 6 and 7): each flag in any position, at
// most once; `waive` is never a word of `check`; the note decodes as a
// change's note, so an empty, blank or multi-line note and a missing or
// repeated `--note` are usage errors, as is any other word. The usage text
// names both commands.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import {
  parseArguments,
  RunCheckCommand,
  usage,
  WaiveCheckCommand,
} from "../../src/facade/cli-arguments.ts"
import { config, refused } from "./cli-fixtures.ts"

const parsed = (words: ReadonlyArray<string>) =>
  Result.getOrUndefined(parseArguments([...config, ...words]))?.command

const refusedWords = (...words: ReadonlyArray<string>) => {
  refused(...config, ...words)
}

describe("tl check's arguments (dogfood-26)", () => {
  it("reads --again and --follow in any order", () => {
    expect(parsed(["check"])).toEqual(
      new RunCheckCommand({ again: false, follow: false }),
    )
    expect(parsed(["check", "--again"])).toEqual(
      new RunCheckCommand({ again: true, follow: false }),
    )
    expect(parsed(["check", "--follow", "--again"])).toEqual(
      new RunCheckCommand({ again: true, follow: true }),
    )
    expect(parsed(["check", "--again", "--follow"])).toEqual(
      new RunCheckCommand({ again: true, follow: true }),
    )
  })

  it("refuses a repeated flag and any other word", () => {
    refusedWords("check", "--again", "--again")
    refusedWords("check", "--follow", "--follow")
    refusedWords("check", "now")
    refusedWords("check", "--note", "x")
  })

  it("reads check waive with its note, kept as given", () => {
    expect(parsed(["check", "waive", "--note", "  tools down  "])).toEqual(
      new WaiveCheckCommand({ note: "  tools down  " }),
    )
  })

  it("refuses a missing, repeated, blank or multi-line note", () => {
    refusedWords("check", "waive")
    refusedWords("check", "waive", "--note")
    refusedWords("check", "waive", "--note", "a", "--note", "b")
    refusedWords("check", "waive", "--note", "   ")
    refusedWords("check", "waive", "--note", "")
    refusedWords("check", "waive", "--note", "one\ntwo")
    refusedWords("check", "waive", "--note", "x", "--again")
  })

  it("names both commands in the usage text", () => {
    expect(usage).toContain("check [--again] [--follow]")
    expect(usage).toContain("check waive --note <reason>")
  })
})
