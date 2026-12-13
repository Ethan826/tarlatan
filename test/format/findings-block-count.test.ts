// One json block per reply (dogfood-39 ruling 3; the owner is strict on
// input): a reviewer's final message with two or more fenced blocks whose
// trimmed info string is `json` fails with MalformedFindings naming the
// count, whatever the blocks hold. The count follows the scanner's fence
// rules (CommonMark 0.31.2, section 4.5): a block with another info string,
// or a json fence inside another block, does not count; a block left open
// at the end of the message does. New behavior; at the base every
// two-block case below decodes the last block.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import {
  MalformedFindings,
  NoFindingsBlock,
} from "../../src/domain/findings.ts"
import { decodeFindingsBlock } from "../../src/format/findings.ts"
import { fence, message, block, twoFindings } from "./findings-fixtures.ts"

const decodedTwo = [
  {
    id: "F1",
    severity: "blocking",
    file: Option.some("src/a.ts"),
    summary: "Wrong sum.",
  },
  {
    id: "F2",
    severity: "minor",
    file: Option.none(),
    summary: "Name is unclear.",
  },
]

const oneFinding = JSON.stringify([
  { id: "F9", severity: "major", summary: "Another." },
])

/** The failure for a reply with `count` json blocks, in the ruled words. */
const tooMany = (count: number) =>
  Result.fail(
    new MalformedFindings({
      reason:
        `the reply holds ${String(count)} json blocks; ` +
        "the brief asks for one",
    }),
  )

describe("decodeFindingsBlock: one json block", () => {
  it("fails with NoFindingsBlock when there is no json block", () => {
    expect(decodeFindingsBlock(message("Fine.", block("ts", "[]")))).toEqual(
      Result.fail(new NoFindingsBlock()),
    )
  })

  it("decodes one valid block, one empty and one malformed as before", () => {
    expect(decodeFindingsBlock(block("json", twoFindings))).toEqual(
      Result.succeed(decodedTwo),
    )
    expect(decodeFindingsBlock(block("json", "[]"))).toEqual(Result.succeed([]))
    const malformed = decodeFindingsBlock(block("json", "not json"))
    expect(
      Option.map(Result.getFailure(malformed), Schema.is(MalformedFindings)),
    ).toEqual(Option.some(true))
  })

  it("counts a json info string padded with spaces", () => {
    expect(decodeFindingsBlock(block("  json  ", "[]"))).toEqual(
      Result.succeed([]),
    )
    const text = message(block(" json", "[]"), block("json ", "[]"))
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })

  it("refuses two json blocks with identical valid bodies", () => {
    const text = message(block("json", twoFindings), block("json", twoFindings))
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })

  it("refuses two different valid blocks", () => {
    const text = message(block("json", twoFindings), block("json", oneFinding))
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })

  it("refuses findings followed by an empty list", () => {
    const text = message(
      "Findings:",
      block("json", twoFindings),
      "Or, if you prefer:",
      block("json", "[]"),
    )
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })

  it("refuses an empty list followed by findings", () => {
    const text = message(block("json", "[]"), block("json", twoFindings))
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })

  it("refuses a malformed draft followed by a valid block", () => {
    const text = message(block("json", "[{ id: F1"), block("json", oneFinding))
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })

  it("refuses three json blocks, naming three", () => {
    const text = message(
      block("json", "[]"),
      block("json", oneFinding),
      block("json", "[]"),
    )
    expect(decodeFindingsBlock(text)).toEqual(tooMany(3))
  })

  it("does not count a block with another info string beside it", () => {
    const text = message(
      block("ts", "const findings = []"),
      block("json", twoFindings),
      block("jsonc", "[]"),
    )
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed(decodedTwo))
  })

  it("does not count a json fence inside a four-backtick block", () => {
    const text = message(
      "````markdown",
      block("json", "[]"),
      "````",
      block("json", twoFindings),
    )
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed(decodedTwo))
  })

  it("counts a second json block left open at the end", () => {
    const text = message(block("json", twoFindings), `${fence}json`, "[]")
    expect(decodeFindingsBlock(text)).toEqual(tooMany(2))
  })
})
