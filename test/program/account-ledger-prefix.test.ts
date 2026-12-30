// The section "Findings" changes nothing else `tl account` prints
// (dogfood-53, ruling 6, fact 10; new behavior): for sessions with and
// without findings, with and without `--to`, the text the base revision
// printed, a fixed literal (account-ledger-prefix-expected.ts), followed by
// the section's heading, is an exact prefix of the new text; the new JSON
// is the base revision's JSON byte for byte up to its last field, then
// `findings`; and with no finding the section says so. Counterexample: an
// existing line moved or reworded, a key renamed, or the section anywhere
// but last.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import type { Account } from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import { accountPrinted } from "../../src/facade/cli-print.ts"
import { renderAccount } from "../../src/format/account.ts"
import { noFindingRaised } from "../../src/format/account-ledger.ts"
import { accountSession, closed } from "../features/account-fixtures.ts"
import { constructedFiles } from "./account-copy-fixtures.ts"
import { file } from "./account-fake-git.ts"
import { justifiedOver, landingGit } from "./account-justify-run.ts"
import { holding } from "./account-ledger-fixtures.ts"
import {
  type PrefixCaseName,
  printedBefore,
} from "./account-ledger-prefix-expected.ts"
import { answersF1, correction3, review2 } from "./account-ledger-sessions.ts"
import type { FakeDirectory } from "./account-state-files.ts"
import { constructed, implemented, repository } from "./account-trees.ts"

/** The landed commit's parent, and the landed commit. */
const parent = Revision.make("e".repeat(40))
const landed = Revision.make("f".repeat(40))

/** The made-up repository with the two commits. */
const withCommits = {
  ...repository,
  [parent]: { "a.txt": file("a") },
  [landed]: { "a.txt": file("4"), "b.txt": file("5") },
}

/** What `rev-parse` resolves: the landed commit and its parent. */
const resolving = {
  [`${landed}^{commit}`]: landed,
  [`${landed}^1^{commit}`]: parent,
}

/** A session whose review raised two findings, one answered. */
const withFindings = [...implemented, ...review2(), ...correction3(), closed()]

/** The session with no finding, and its state directory. */
const noFinding = { events: constructed, entries: constructedFiles }

/** The session with two findings, and its state directory. */
const twoFindings = { events: withFindings, entries: holding(answersF1) }

/** One case: the log, the state and whether it lands. */
interface PrefixCase {
  readonly name: PrefixCaseName
  readonly events: ReadonlyArray<ProjectEvent>
  readonly entries: FakeDirectory
  readonly to: boolean
}

/** Each session with and without `--to`. */
const cases: ReadonlyArray<PrefixCase> = [
  { name: "no finding", ...noFinding, to: false },
  { name: "two findings", ...twoFindings, to: false },
  { name: "no finding, to", ...noFinding, to: true },
  { name: "two findings, to", ...twoFindings, to: true },
]

/** Where the section begins. */
const sectionStart = "\n\n## Findings\n\n"

/** The section with no finding. */
const emptySection = `${sectionStart}${noFindingRaised}`

/** How the base's JSON ends: its last field's line, then the brace. */
const jsonEnd = "\n}"

/** What follows the base's last field in the new JSON. */
const findingsKey = ',\n  "findings": '

/** The JSON printout of `account`, as its text. */
const jsonTextOf = (account: Account) =>
  Effect.map(
    accountPrinted(
      new ShowAccount({ session: Option.some(accountSession), json: true }),
      Effect.succeed(account),
    ),
    (out) => out.text,
  )

/** The run options of a case. */
const optionsOf = (each: PrefixCase) =>
  each.to ? { git: landingGit(withCommits, resolving).git, to: landed } : {}

describe("tl account's text and JSON around the section", () => {
  it.effect("keeps the base's text as a prefix and its JSON fields", () =>
    Effect.gen(function* () {
      for (const each of cases) {
        const { built } = yield* justifiedOver(
          each.events,
          withCommits,
          each.entries,
          optionsOf(each),
        )
        expect([each.name, Option.isSome(built.landing)]).toEqual([
          each.name,
          each.to,
        ])
        const base = printedBefore[each.name].text
        expect(base).not.toContain("## Findings")
        const text = renderAccount(built)
        expect([each.name, text.slice(0, base.length)]).toEqual([
          each.name,
          base,
        ])
        expect([each.name, text.slice(base.length)]).toEqual([
          each.name,
          expect.stringMatching(/^\n\n## Findings\n\n/),
        ])
        const baseJson = printedBefore[each.name].json
        expect(baseJson).not.toContain('\n  "findings"')
        expect(baseJson.endsWith(jsonEnd)).toBe(true)
        const fields = baseJson.slice(0, -jsonEnd.length)
        const json = yield* jsonTextOf(built)
        expect([each.name, json.slice(0, fields.length)]).toEqual([
          each.name,
          fields,
        ])
        expect([each.name, json.slice(fields.length)]).toEqual([
          each.name,
          expect.stringMatching(/^,\n {2}"findings": \[[^]*\]\n\}$/),
        ])
        expect(json.slice(fields.length).startsWith(findingsKey)).toBe(true)
      }
    }),
  )

  it.effect("says so when no finding was raised, and counts them", () =>
    Effect.gen(function* () {
      const none = yield* justifiedOver(
        constructed,
        repository,
        constructedFiles,
      )
      expect(none.built.findings).toEqual([])
      expect(renderAccount(none.built).endsWith(emptySection)).toBe(true)
      const two = yield* justifiedOver(
        withFindings,
        repository,
        holding(answersF1),
      )
      const counts =
        "- 2 findings: 0 overruled; 0 settled; 0 answered, reviewed; " +
        "1 answered, not reviewed; 0 not attributable; 0 superseded; 1 open"
      expect(renderAccount(two.built).endsWith(counts)).toBe(true)
    }),
  )
})
