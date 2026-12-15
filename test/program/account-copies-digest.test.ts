// A correction's findings copy is found by the digest its approval
// records, never by its name (dogfood-40b2 ruling 1; new behavior): under
// each legacy name, under the current one, and in an incomplete-findings
// file it is found; a name that does not hold `findings` or end `.md` is
// not a candidate; a file named for the right digest but holding other
// bytes is not taken, and with no file holding the digest the row is
// "findings copy missing" and the account incomplete, exit 3; two
// corrections are each paired with the copy of their own digest. Base
// stub: `account` without justification (every justification empty).
// Counterexamples: a lookup by name; a copy trusted by its file name.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  CopyMissing,
  FreeFormCopy,
} from "../../src/domain/account-justification.ts"
import type { Account } from "../../src/domain/account.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import {
  accountPrinted,
  incompleteAccountStatus,
} from "../../src/facade/cli-print.ts"
import {
  accountSession,
  atOpen,
  attempt,
  closed,
  opened,
} from "../features/account-fixtures.ts"
import { digestOf, finding, utf8 } from "./account-copy-fixtures.ts"
import { correction, review } from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { type FakeDirectory, inState } from "./account-state-files.ts"
import { repository, trees } from "./account-trees.ts"

/** The copy the one correction of `oneCorrection` was approved with. */
const copyText = "Fix F1 first.\n"

/** {@link copyText}'s bytes. */
const copy = utf8(copyText)

/** The digest of {@link copy}, as the approval records it. */
const digest = digestOf(copy)

/** The base to open, the implementer: positions 1-6. */
const implementedEvents = [
  opened(),
  atOpen(trees.open),
  ...attempt(1, Roles.Implementer, trees.open, trees.implemented),
]

/** A review of the implemented tree, with one finding: positions 7-11. */
const firstReview = review(2, trees.implemented, trees.implemented, [
  finding("F1", "major"),
])

/** A correction of review 2 approved with `copy`: 12-16, adds review.txt. */
const oneCorrection = [
  ...implementedEvents,
  ...firstReview,
  ...correction(3, 2, trees.implemented, trees.reviewed, 1, copy),
  closed(),
]

/** The names a copy has had in the state directories. */
const legacyNames = [
  "s-acct.op-2.findings.md",
  "s-acct.findings-1.md",
  "s-acct.round1-findings.md",
  `s-acct.op-2.${digest}.findings.md`,
  "s-acct.op-2.incomplete-findings.md",
]

/** State directories none of whose candidates holds the copy's bytes. */
const withoutCopy: ReadonlyArray<FakeDirectory> = [
  { [`s-acct.op-2.${digest}.findings.md`]: utf8("other bytes\n") },
  { "s-acct.op-2.findings.txt": copy, "s-acct.op-2.notes.md": copy },
  {},
]

/** The account of the one correction over `entries`. */
const oneOver = (entries: FakeDirectory) =>
  justifiedOver(oneCorrection, repository, entries)

/** `built` printed as Markdown, with its status. */
const printedOf = (built: Account) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json: false }),
    Effect.succeed(built),
  )

/** The free-form copy found at `name`. */
const freeFormAt = (name: string, text: string) =>
  new FreeFormCopy({ path: inState(name), text })

describe("tl account's findings copies, by digest", () => {
  it.effect("finds a copy under each name it has had, by its bytes", () =>
    Effect.gen(function* () {
      for (const name of legacyNames) {
        const { built } = yield* oneOver({
          [name]: copy,
          "s-acct.notes.md": utf8("other notes\n"),
        })
        expect([name, built.justifications[2]]).toMatchObject([
          name,
          { copy: freeFormAt(name, copyText) },
        ])
        expect([name, built.complete]).toEqual([name, true])
      }
    }),
  )

  it.effect("takes no file by its name: other bytes are not the copy", () =>
    Effect.gen(function* () {
      for (const entries of withoutCopy) {
        const { built } = yield* oneOver(entries)
        expect(built.justifications[2]).toMatchObject({
          copy: new CopyMissing({ sha256: Option.some(digest) }),
        })
        expect(built.complete).toBe(false)
        const printed = yield* printedOf(built)
        expect(printed.status).toBe(incompleteAccountStatus)
        expect(printed.text).toContain(
          "- row 3, correction 1: findings copy missing; no file holds " +
            `digest ${digest}`,
        )
      }
    }),
  )

  it.effect("pairs each correction with the copy of its own digest", () =>
    Effect.gen(function* () {
      const [firstText, secondText] = ["First: F1.\n", "Second: F2.\n"]
      const [first, second] = [utf8(firstText), utf8(secondText)]
      const misnamed = `s-acct.op-4.${digestOf(second)}.findings.md`
      const legacy = "s-acct.round1-findings.md"
      const events = [
        ...implementedEvents,
        ...firstReview,
        ...correction(3, 2, trees.implemented, trees.reviewed, 1, first),
        ...review(4, trees.reviewed, trees.reviewed, [finding("F2", "minor")]),
        ...correction(5, 4, trees.reviewed, trees.changed, 2, second),
        closed(),
      ]
      const { built } = yield* justifiedOver(events, repository, {
        [misnamed]: first,
        [legacy]: second,
        "s-acct.findings-2.md": utf8("a decoy\n"),
      })
      expect(built.justifications.slice(2)).toMatchObject([
        {
          round: 1,
          reviewOpId: Option.some("op-2"),
          copy: freeFormAt(misnamed, firstText),
        },
        {
          round: 2,
          reviewOpId: Option.some("op-4"),
          copy: freeFormAt(legacy, secondText),
        },
      ])
      expect(built.complete).toBe(true)
    }),
  )
})
