// Evidence `tl account` must judge though no row of the correction shows
// it (review mxnbusg2-bevhyn F3 and F4; new behavior). F3: a correction
// whose start and end trees are equal has no row, yet its copy and its
// stopped review's handoff are read and judged as any correction's: a
// missing copy or an unreadable handoff leaves the account incomplete, and
// a found copy keeps it complete. F4: a logged change naming a recorded
// finding that no contract copy shows (a change answered it, and the owner
// overruled it) is shown beside that finding, with its ruling, in the
// Markdown and in the JSON. Counterexamples: correction needs taken from
// the shown rows, so an empty-diff correction exits 0 with no copy; a
// change's named finding shown nowhere, or without its ruling.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import {
  ChangeJustified,
  CopyMissing,
  CorrectionJustified,
  FreeFormCopy,
  HandoffUnreadable,
} from "../../src/domain/account-justification.ts"
import { AccountRowKinds } from "../../src/domain/account-vocabularies.ts"
import { Account } from "../../src/domain/account.ts"
import { RulingId } from "../../src/domain/ids.ts"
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
  op,
  opened,
} from "../features/account-fixtures.ts"
import { digestOf, finding, utf8 } from "./account-copy-fixtures.ts"
import {
  correction,
  handoffName,
  notedChange,
  overruled,
  review,
  stoppedHandoff,
  stoppedReview,
} from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { inState } from "./account-state-files.ts"
import { repository, trees } from "./account-trees.ts"

/** The finding the review records, on a line of a.txt. */
const f1 = finding("F1", "major", "a.txt:3")

/** The free-form copy the correction was given. */
const given = utf8("Fix F1, please.\n")

/** Where the copy is kept. */
const givenName = `s-acct.op-2.${digestOf(given)}.findings.md`

/** The implementer: positions 1-6. */
const implementer = [
  opened(),
  atOpen(trees.open),
  ...attempt(1, Roles.Implementer, trees.open, trees.implemented),
]

/** A review that records F1, then a correction that changes nothing. */
const unchangedAfterReview = [
  ...implementer,
  ...review(2, trees.implemented, trees.implemented, [f1]),
  ...correction(3, 2, trees.implemented, trees.implemented, 1, given),
  closed(),
]

/** The stopped review's handoff, reporting F1. */
const handoff = stoppedHandoff([f1])

/** A stopped review, then a correction that changes nothing. */
const unchangedAfterStop = [
  ...implementer,
  ...stoppedReview(2, trees.implemented, trees.implemented, handoff),
  ...correction(3, 2, trees.implemented, trees.implemented, 1, given),
  closed(),
]

/**
 * The note of the change that answered F1. Changed for owner ruling R8:
 * "op-2:F1." no longer names F1, so the id stands as a whole token.
 */
const changeNote = "Answers op-2:F1 by hand."

/** A review, a change naming its F1, and the owner's overrule of F1. */
const changeThenOverrule = [
  ...implementer,
  ...review(2, trees.implemented, trees.implemented, [f1]),
  ...notedChange(3, trees.implemented, trees.reviewed, changeNote),
  ...overruled(2, "F1", 1, "F1 is moot"),
  closed(),
]

/** `built` printed, as Markdown or as JSON, with its status. */
const printedOf = (built: Account, json: boolean) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json }),
    Effect.succeed(built),
  )

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** The correction that changed no path, its copy shown as `copy`. */
const unchanged = (copy: CorrectionJustified["copy"]) =>
  new CorrectionJustified({
    round: 1,
    reviewOpId: Option.some(op(2)),
    copy,
    paths: [],
  })

/** The copy as found: free-form. */
const freeForm = new FreeFormCopy({
  path: inState(givenName),
  text: "Fix F1, please.\n",
})

/** The stopped review's handoff, absent from the state directory. */
const noHandoff = new HandoffUnreadable({
  reviewOpId: op(2),
  detail: `no regular file at ${inState(handoffName(2))}`,
  copyMissing: Option.none(),
})

/** Whether the account shows a correction row. */
const hasCorrectionRow = (built: Account) =>
  built.rows.some((row) => row.kind === AccountRowKinds.Correction)

describe("tl account's evidence for a correction with no row", () => {
  it.effect("reads its copy: missing is incomplete, found is not", () =>
    Effect.gen(function* () {
      const missing = yield* justifiedOver(unchangedAfterReview, repository, {})
      expect(hasCorrectionRow(missing.built)).toBe(false)
      expect(missing.built.unchangedCorrections).toEqual([
        unchanged(new CopyMissing({ sha256: Option.some(digestOf(given)) })),
      ])
      expect(missing.built.complete).toBe(false)
      const printed = yield* printedOf(missing.built, false)
      expect(printed.status).toBe(incompleteAccountStatus)
      expect(printed.text).toContain(
        "- changed no path, correction 1: findings copy missing; no file " +
          `holds digest ${digestOf(given)}`,
      )
      const found = yield* justifiedOver(unchangedAfterReview, repository, {
        [givenName]: given,
      })
      expect(found.built.unchangedCorrections).toEqual([unchanged(freeForm)])
      expect(found.built.complete).toBe(true)
      expect((yield* printedOf(found.built, false)).status).toBe(0)
    }),
  )

  it.effect("reads its stopped review's handoff", () =>
    Effect.gen(function* () {
      const { built } = yield* justifiedOver(unchangedAfterStop, repository, {
        [givenName]: given,
      })
      expect(built.unchangedCorrections).toEqual([unchanged(noHandoff)])
      expect(built.complete).toBe(false)
      const printed = yield* printedOf(built, false)
      expect(printed.status).toBe(incompleteAccountStatus)
      expect(printed.text).toContain(
        "- changed no path, correction 1: handoff unreadable: op-2: ",
      )
    }),
  )
})

describe("tl account's finding named by a change and no copy", () => {
  it.effect("shows the change beside the finding and its ruling", () =>
    Effect.gen(function* () {
      const { built } = yield* justifiedOver(changeThenOverrule, repository, {})
      expect(built.justifications[2]).toEqual(
        new ChangeJustified({ note: changeNote, named: ["op-2:F1"] }),
      )
      expect(built.namedFindings).toEqual([
        {
          qualifiedId: "op-2:F1",
          severity: "major",
          path: Option.some("a.txt"),
          edited: Option.none(),
          answeredBy: Option.none(),
          overruled: Option.some({
            rulingId: RulingId.make("R1"),
            ruling: "F1 is moot",
            note: "note on F1",
          }),
          namedBy: [op(3)],
        },
      ])
      expect(built.complete).toBe(true)
      const markdown = yield* printedOf(built, false)
      const json = yield* printedOf(built, true)
      expect([markdown.status, json.status]).toEqual([0, 0])
      expect(markdown.text).toContain(
        "- finding op-2:F1 (major), path `a.txt`: shown by no correction's " +
          "copy; overruled, ruling R1: F1 is moot; note: note on F1; named " +
          "by logged change op-3",
      )
      const decoded = yield* decodedJson(json.text)
      expect(decoded.namedFindings).toEqual(built.namedFindings)
      expect(json.text).toContain("F1 is moot")
    }),
  )
})
