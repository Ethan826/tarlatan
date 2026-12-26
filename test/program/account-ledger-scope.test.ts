// Which json block and which events `tl account`'s section "Findings" reads
// (dogfood-53, owner rulings R3 and R4; new behavior), through Program's
// account. A usable review from before `FindingsRecorded` is read by the
// rule it was judged by, its last json block, and no earlier block is tried
// when that one does not decode; a stopped review keeps today's decoder,
// which refuses two blocks. An event of another session that names the
// selected session's review changes nothing in the section, also through
// the justification's read of a correction (owner ruling R6).
// Counterexamples: a legacy review made unreadable by an earlier block, or
// read from it; a stopped review read by its last block; a foreign record
// replacing the session's findings, a foreign overrule taken as its own, a
// foreign approval's copy taken for the correction's, or a foreign report's
// handoff read for the session's review.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Roles } from "../../src/domain/roles.ts"
import { accountWith } from "../../src/features/account-rebuilt.ts"
import { blockReasons } from "../../src/program/account-ledger-reads.ts"
import { attempt, closed } from "../features/account-fixtures.ts"
import { digestOf, utf8 } from "./account-copy-fixtures.ts"
import { approved } from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { accountBefore } from "./account-ledger-before.ts"
import {
  answering,
  crashedReview,
  holding,
  legacyReview,
  rowsOf,
  withHandoff,
} from "./account-ledger-fixtures.ts"
import {
  foreignApproval,
  foreignFindings,
  foreignHandoffName,
  foreignOverrule,
  foreignReport,
} from "./account-ledger-foreign.ts"
import {
  answersF1,
  correction3,
  f2,
  review2,
} from "./account-ledger-sessions.ts"
import { implemented, repository, trees } from "./account-trees.ts"

/** A paragraph `text`, then a json block holding `body`. */
const blockOf = (text: string, body: string) =>
  `${text}\n\n\`\`\`json\n${body}\n\`\`\`\n`

/** A json block's body listing F1 of `review.txt`, major. */
const f1Body =
  '[{"id": "F1", "severity": "major", "file": "review.txt", ' +
  '"summary": "summary of F1"}]'

/** A json block's body listing F2 of `a.txt:9`, minor. */
const f2Body =
  '[{"id": "F2", "severity": "minor", "file": "a.txt:9", ' +
  '"summary": "summary of F2"}]'

/** A reply holding `blocks`, one after the other. */
const replyOf = (...blocks: ReadonlyArray<string>) => utf8(blocks.join("\n"))

/** The marker a stopped review's reply holds. */
const marker = "Review incomplete: ran out of turns"

/** The ledger of review 2 reporting `handoff`, from before the event. */
const legacyRows = (handoff: Uint8Array) =>
  Effect.map(
    justifiedOver(
      [
        ...implemented,
        ...legacyReview(2, trees.implemented, handoff),
        closed(),
      ],
      repository,
      withHandoff(2, handoff),
    ),
    ({ built }) => ({ rows: rowsOf(built), complete: built.complete }),
  )

/** A json block's body listing F1, then F2. */
const bothBody = `${f1Body.slice(0, -1)}, ${f2Body.slice(1)}`

describe("tl account's findings by the rule each review was judged by", () => {
  it.effect("reads a legacy review's last block, not an earlier one", () =>
    Effect.gen(function* () {
      const handoff = replyOf(
        blockOf("Draft.", "[]"),
        blockOf("Final.", f1Body),
      )
      expect(yield* legacyRows(handoff)).toEqual({
        rows: [["op-2:F1", "open"]],
        complete: true,
      })
    }),
  )

  it.effect("makes a legacy review unreadable when its last block is", () =>
    Effect.gen(function* () {
      const handoff = replyOf(
        blockOf("Draft.", f1Body),
        blockOf("Then:", '[{"id": 1}]'),
      )
      const { rows, complete } = yield* legacyRows(handoff)
      expect(rows).toEqual([
        [
          "op-2",
          "findings unreadable",
          expect.stringMatching(`^${blockReasons.malformed}: `),
        ],
      ])
      expect(complete).toBe(false)
    }),
  )

  it.effect("keeps today's decoder for a stopped review with two blocks", () =>
    Effect.gen(function* () {
      const handoff = replyOf(blockOf(marker, f1Body), blockOf("More.", f2Body))
      const { built } = yield* justifiedOver(
        [
          ...implemented,
          ...crashedReview(2, trees.implemented, handoff),
          closed(),
        ],
        repository,
        withHandoff(2, handoff),
      )
      expect(rowsOf(built)).toEqual([
        [
          "op-2",
          "findings unreadable",
          `${blockReasons.malformed}: ` +
            "the reply holds 2 json blocks; the brief asks for one",
        ],
      ])
      expect(built.complete).toBe(false)
    }),
  )
})

describe("tl account's findings of the selected session only", () => {
  it.effect("leaves out another session's record and overrule", () =>
    Effect.gen(function* () {
      const events = [
        ...implemented,
        ...review2(),
        foreignFindings,
        ...foreignOverrule,
        ...correction3(),
        closed(),
      ]
      const entries = holding(answersF1)
      const { built } = yield* justifiedOver(events, repository, entries)
      expect(rowsOf(built)).toEqual([
        ["op-2:F1", "answered, not reviewed"],
        ["op-2:F2", "open"],
      ])
      const before = yield* accountBefore(events, repository, entries)
      expect(accountWith(built, { findings: [] })).toEqual(before)
    }),
  )

  it.effect("reads the session's own approval, not a foreign one", () =>
    Effect.gen(function* () {
      const answersF2 = answering(2, [f2])
      const events = [
        ...implemented,
        ...review2(),
        approved(2, trees.implemented, Option.some(digestOf(answersF1))),
        foreignApproval(answersF2),
        ...attempt(3, Roles.Corrector, trees.implemented, trees.reviewed, 1),
        closed(),
      ]
      const entries = holding(answersF1, answersF2)
      const { built } = yield* justifiedOver(events, repository, entries)
      expect(rowsOf(built)).toEqual([
        ["op-2:F1", "answered, not reviewed"],
        ["op-2:F2", "open"],
      ])
      const before = yield* accountBefore(events, repository, entries)
      expect(accountWith(built, { findings: [] })).toEqual(before)
    }),
  )

  it.effect("reads the session's own report, not a foreign one", () =>
    Effect.gen(function* () {
      const own = replyOf(blockOf("Final.", bothBody))
      const foreign = replyOf(blockOf("Final.", f2Body))
      const events = [
        ...implemented,
        ...legacyReview(2, trees.implemented, own),
        foreignReport(foreign),
        ...correction3(),
        closed(),
      ]
      const entries = {
        ...holding(answersF1),
        ...withHandoff(2, own),
        [foreignHandoffName]: foreign,
      }
      const { built } = yield* justifiedOver(events, repository, entries)
      expect(rowsOf(built)).toEqual([
        ["op-2:F1", "answered, not reviewed"],
        ["op-2:F2", "open"],
      ])
      const before = yield* accountBefore(events, repository, entries)
      expect(accountWith(built, { findings: [] })).toEqual(before)
    }),
  )
})
