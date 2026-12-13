// The reviewer's findings block (plan "Outcomes and usable attempts",
// "Profiles, environment and briefs"): the one fenced block whose info
// string is `json` in the final message (dogfood-39 ruling 3), decoded as a
// list of findings, and the owner's draft findings.md rendered from it.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result, Schema } from "effect"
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

/** The failure for a reply with two json blocks (dogfood-39 ruling 3). */
const twoBlocks = new MalformedFindings({
  reason: "the reply holds 2 json blocks; the brief asks for one",
})

/** Whether `result` failed with a {@link MalformedFindings}. */
const failedMalformed = (result: ReturnType<typeof decodeFindingsBlock>) =>
  Option.map(Result.getFailure(result), Schema.is(MalformedFindings))

describe("decodeFindingsBlock", () => {
  it("decodes the findings in a json block", () => {
    const text = message("Review done.", block("json", twoFindings), "Bye.")
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed(decodedTwo))
  })

  it("decodes an empty list as no findings", () => {
    expect(decodeFindingsBlock(block("json", "[]"))).toEqual(Result.succeed([]))
  })

  it("fails with NoFindingsBlock when there is no block", () => {
    expect(decodeFindingsBlock("Looks good to me.")).toEqual(
      Result.fail(new NoFindingsBlock()),
    )
  })

  it("fails with MalformedFindings when the block is not JSON", () => {
    const result = decodeFindingsBlock(block("json", "[{ id: F1 }"))
    expect(failedMalformed(result)).toEqual(Option.some(true))
  })

  it("fails with MalformedFindings when an entry lacks a summary", () => {
    const body = JSON.stringify([{ id: "F1", severity: "minor" }])
    const result = decodeFindingsBlock(block("json", body))
    expect(failedMalformed(result)).toEqual(Option.some(true))
  })

  it("fails with MalformedFindings when the block is not an array", () => {
    const body = JSON.stringify({ id: "F1", severity: "minor", summary: "x" })
    const result = decodeFindingsBlock(block("json", body))
    expect(failedMalformed(result)).toEqual(Option.some(true))
  })

  it("fails with MalformedFindings when a field is empty", () => {
    const body = JSON.stringify([{ id: "", severity: "minor", summary: "x" }])
    const result = decodeFindingsBlock(block("json", body))
    expect(failedMalformed(result)).toEqual(Option.some(true))
  })

  it(
    "fails with MalformedFindings naming the id when two findings share it " +
      "(dogfood-6)",
    () => {
      const body = JSON.stringify([
        { id: "F1", severity: "major", summary: "First." },
        { id: "F2", severity: "minor", summary: "Second." },
        { id: "F1", severity: "minor", summary: "Third." },
      ])
      expect(decodeFindingsBlock(block("json", body))).toEqual(
        Result.fail(
          new MalformedFindings({
            reason: "finding id F1 appears more than once",
          }),
        ),
      )
    },
  )

  it(
    "decodes a block of 20,000 findings whose ids are distinct (dogfood-6 " +
      "F2)",
    () => {
      const count = 20_000
      const body = JSON.stringify(
        Arr.makeBy(count, (index) => ({
          id: `F${String(index)}`,
          severity: "minor",
          summary: "x",
        })),
      )
      expect(
        Result.map(decodeFindingsBlock(block("json", body)), Arr.length),
      ).toEqual(Result.succeed(count))
    },
  )

  // Dogfood-39 ruling 3 reverses the next two cases (plan decision P8's
  // "earlier blocks are not read"): a reply with two json blocks is
  // malformed, whatever they hold.
  it("fails with MalformedFindings when there are two json blocks", () => {
    const earlierFindings = JSON.stringify([
      { id: "F0", severity: "minor", summary: "Superseded." },
    ])
    const text = message(
      block("json", earlierFindings),
      "On reflection:",
      block("json", twoFindings),
    )
    expect(decodeFindingsBlock(text)).toEqual(Result.fail(twoBlocks))
  })

  it("fails with MalformedFindings when the first of two is malformed", () => {
    const text = message(block("json", "not json"), block("json", "[]"))
    expect(decodeFindingsBlock(text)).toEqual(Result.fail(twoBlocks))
  })

  it("ignores a fence whose info string is not json", () => {
    const text = message(block("json", "[]"), block("ts", "const a = 1"))
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed([]))
  })

  it("ignores a json fence inside a block of another language", () => {
    const text = message(
      block("json", "[]"),
      "````markdown",
      block("json", "not json"),
      "````",
    )
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed([]))
  })

  it("does not close a block at a shorter fence", () => {
    const text = message(
      block("json", "[]"),
      "````markdown",
      fence,
      block("json", "not json"),
      "````",
    )
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed([]))
  })

  it("does not close a backtick block at a tilde fence", () => {
    const text = message(`${fence}json`, "[]", "~~~", fence)
    const result = decodeFindingsBlock(text)
    expect(failedMalformed(result)).toEqual(Option.some(true))
  })

  it("does not take a json info string with more words as json", () => {
    const text = block("json findings", "[]")
    expect(decodeFindingsBlock(text)).toEqual(
      Result.fail(new NoFindingsBlock()),
    )
  })

  it("fails with NoFindingsBlock when only other fences are present", () => {
    expect(decodeFindingsBlock(block("ts", "[]"))).toEqual(
      Result.fail(new NoFindingsBlock()),
    )
  })

  it("reads a block whose lines end in CRLF", () => {
    const text = `${fence}json\r\n[]\r\n${fence}\r\n`
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed([]))
  })

  it("reads an unclosed json block to the end of the message", () => {
    const text = message(`${fence}json`, "[]")
    expect(decodeFindingsBlock(text)).toEqual(Result.succeed([]))
  })
})
