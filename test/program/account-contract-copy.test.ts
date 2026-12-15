// What justified each row, from a copy that keeps the findings file
// contract (dogfood-40b2 rulings 2 and 3; new behavior), over the session
// of account-contract-cases.ts: the implementer's task by path and digest
// with the work present at open; each answered finding by qualified id and
// recorded severity, each finding the copy left out as "left out", the
// owner's notes verbatim; a finding's path is its recorded `file` without
// `:<digits>`, with an edited or missing `File:` line shown beside it;
// each path the correction changed with the answered findings naming it,
// a directory as a prefix; a logged change's note and the finding it
// names, beside that finding; an overruled finding with its ruling, an
// answered one never "open", in Markdown and in JSON. A free-form copy is
// printed whole and the account stays complete. Base stub: `account`
// without justification. Counterexamples: left-out findings dropped; notes
// summarized; the edited line as the path; a note's id ignored or matched
// inside a longer one; "open" for an answered finding; free-form counted
// as incomplete.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import {
  ChangeJustified,
  CorrectionJustified,
  FreeFormCopy,
  NotJustified,
  TaskJustified,
} from "../../src/domain/account-justification.ts"
import { Account } from "../../src/domain/account.ts"
import { Sha256 } from "../../src/domain/session.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import { accountPrinted } from "../../src/facade/cli-print.ts"
import { accountSession, op } from "../features/account-fixtures.ts"
import {
  accountWith,
  changeNote,
  copy,
  copyName,
  expectedCorrection,
  expectedLines,
  lead,
  taskDigest,
} from "./account-contract-cases.ts"
import { utf8 } from "./account-copy-fixtures.ts"
import { inState } from "./account-state-files.ts"

/** `built` printed, as Markdown or as JSON, with its status. */
const printedOf = (built: Account, json: boolean) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json }),
    Effect.succeed(built),
  )

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** The lines of `markdown` that show a finding. */
const findingLines = (markdown: string) =>
  markdown.split("\n").filter((line) => line.includes(": finding "))

describe("tl account's justification from a contract copy", () => {
  it.effect("shows each finding, the notes, paths and the task", () =>
    Effect.gen(function* () {
      const built = yield* accountWith(copy, copyName)
      expect(built.justifications).toEqual([
        new NotJustified(),
        new TaskJustified({
          taskPath: "/state/task.md",
          taskSha256: Sha256.make(taskDigest),
          priorWork: ["wip.txt"],
        }),
        expectedCorrection,
        new ChangeJustified({ note: changeNote, named: ["op-2:F2"] }),
      ])
      expect(built.complete).toBe(true)
    }),
  )

  it.effect("prints them in Markdown and JSON, never as open", () =>
    Effect.gen(function* () {
      const built = yield* accountWith(copy, copyName)
      const markdown = yield* printedOf(built, false)
      const json = yield* printedOf(built, true)
      expect([markdown.status, json.status]).toEqual([0, 0])
      for (const line of expectedLines) expect(markdown.text).toContain(line)
      expect(findingLines(markdown.text)).toHaveLength(4)
      for (const line of findingLines(markdown.text))
        expect(line).not.toMatch(/\bopen\b/)
      const decoded = yield* decodedJson(json.text)
      expect(decoded.justifications).toEqual(built.justifications)
      expect(json.text).toContain("F3 is out of scope")
    }),
  )

  it.effect("prints a free-form copy whole, and stays complete", () =>
    Effect.gen(function* () {
      const text = "Just fix F1.\n## not a section\nLeave the rest.\n"
      const name = "s-acct.op-2.findings.md"
      const built = yield* accountWith(utf8(text), name)
      expect(built.justifications[2]).toEqual(
        new CorrectionJustified({
          round: 1,
          reviewOpId: Option.some(op(2)),
          copy: new FreeFormCopy({ path: inState(name), text }),
          paths: [],
        }),
      )
      expect(built.complete).toBe(true)
      const markdown = yield* printedOf(built, false)
      expect(markdown.status).toBe(0)
      expect(markdown.text).toContain(
        `${lead} findings copy \`${inState(name)}\`, free-form:\n\n` +
          "```\nJust fix F1.\n## not a section\nLeave the rest.\n\n```",
      )
    }),
  )
})
