// The review brief's "Checks on this tree" (dogfood-27 ruling 5), the whole
// section asserted: the lead, then each entry's name, argv as recorded,
// ending and duration, and its output's tail fenced; an empty output shows
// "(no output)"; `Skipped` and `NotStarted` show the ending alone; bytes
// that are not UTF-8 and a NUL show as U+FFFD; a run of four backticks gets
// a fence of five; a waiver shows its line and note; nothing standing, no
// section. Counterexamples: a raw NUL; a section for a `NotRun`; the
// configured argv in place of the recorded one.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { Exited, NotStarted, Skipped } from "../../src/domain/check-endings.ts"
import { CheckWaived } from "../../src/domain/check-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import { checksSection, WaivedTree } from "../../src/format/brief-checks.ts"
import {
  entryOf,
  head,
  sectionOf,
  standing,
  withOutput,
} from "./brief-checks-fixtures.ts"

const passing = new Exited({ code: 0 })
const docs = entryOf(0, "docs", ["bun", "run", "docs"], passing)
const failing = new Exited({ code: 1 })
const lint = entryOf(1, "check", ["bun", "run", "check"], failing)

/** The one section `checks` gives, as text. */
const shown = (checks: Parameters<typeof checksSection>[0]) =>
  checksSection(checks).join("")

describe("Checks on this tree (dogfood-27 ruling 5)", () => {
  it("shows a passing and a failing command with their tails", () => {
    const checks = standing([
      withOutput(docs, "built\n"),
      withOutput(lint, "error: unused name\n"),
    ])
    expect(shown(checks)).toBe(
      sectionOf(
        `${head(0, "docs", '["bun","run","docs"]', "Exited(0)")}\n\n` +
          "Output:\n\n```text\nbuilt\n```",
        `${head(1, "check", '["bun","run","check"]', "Exited(1)")}\n\n` +
          "Output:\n\n```text\nerror: unused name\n```",
      ),
    )
  })

  it("shows an empty output as (no output)", () => {
    expect(shown(standing([withOutput(docs, "")]))).toBe(
      sectionOf(
        `${head(0, "docs", '["bun","run","docs"]', "Exited(0)")}\n\n` +
          "Output: (no output)",
      ),
    )
  })

  it("ends a last line with no final newline in the fence", () => {
    expect(shown(standing([withOutput(docs, "a\nb")]))).toBe(
      sectionOf(
        `${head(0, "docs", '["bun","run","docs"]', "Exited(0)")}\n\n` +
          "Output:\n\n```text\na\nb\n```",
      ),
    )
  })

  it("shows bytes that are not UTF-8 and a NUL as U+FFFD", () => {
    const bytes = Uint8Array.from([0x61, 0xff, 0x00, 0x62, 0x0a])
    const text = shown(standing([withOutput(docs, bytes)]))
    expect(text).toBe(
      sectionOf(
        `${head(0, "docs", '["bun","run","docs"]', "Exited(0)")}\n\n` +
          "Output:\n\n```text\na��b\n```",
      ),
    )
    expect(text).not.toContain("\u0000")
  })

  it("fences a run of four backticks with five", () => {
    expect(shown(standing([withOutput(docs, "````x````\n")]))).toBe(
      sectionOf(
        `${head(0, "docs", '["bun","run","docs"]', "Exited(0)")}\n\n` +
          "Output:\n\n`````text\n````x````\n`````",
      ),
    )
  })

  it("shows Skipped and NotStarted with the ending alone", () => {
    const skipped = entryOf(2, "test", ["bun", "test"], new Skipped())
    const unstarted = entryOf(
      3,
      "lint",
      ["eslint"],
      new NotStarted({ reason: "no eslint" }),
    )
    const checks = standing([
      withOutput(skipped, "never shown\n"),
      withOutput(unstarted, "never shown\n"),
    ])
    expect(shown(checks)).toBe(
      sectionOf(
        head(2, "test", '["bun","test"]', "Skipped"),
        head(3, "lint", '["eslint"]', 'NotStarted("no eslint")'),
      ),
    )
  })

  it("shows the argv the entry recorded", () => {
    const old = entryOf(0, "docs", ["bun", "run", "old-docs"], passing)
    expect(shown(standing([withOutput(old, "ok\n")]))).toContain(
      'Argv: ["bun","run","old-docs"]',
    )
  })

  it("shows a waiver's line and its note", () => {
    const waived = new CheckWaived({
      sessionId: SessionId.make("s-1"),
      opId: OpId.make("w-1"),
      tree: Revision.make("a".repeat(40)),
      note: "the toolchain is down",
    })
    expect(shown(Option.some(new WaivedTree({ waived })))).toBe(
      "## Checks on this tree\n\n" +
        "The owner waived the check of this tree.\n\n" +
        "Note: the toolchain is down",
    )
  })

  it("is no section with nothing standing", () => {
    expect(checksSection(Option.none())).toEqual([])
  })
})
