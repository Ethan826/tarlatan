// A stopped review's findings in `tl account`'s section "Findings"
// (dogfood-53, input domain, ruling 5, fact 6; new behavior), through
// Program's account and the printer: its findings are listed with no
// correction after it; a handoff that is missing or changed, or marked
// with its block absent or malformed, gives one "findings unreadable" row
// and exit 3 in text and in JSON, where the account was complete before;
// an intact unmarked handoff, and a marked one with an empty list, give no
// row and leave the exit alone. Counterexamples: the review skipped in
// silence; a row for a review that lost nothing.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { unreadableReasons } from "../../src/program/account-handoff.ts"
import { blockReasons } from "../../src/program/account-ledger-reads.ts"
import { closed } from "../features/account-fixtures.ts"
import { utf8 } from "./account-copy-fixtures.ts"
import { handoffName, stoppedHandoff } from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { accountBefore } from "./account-ledger-before.ts"
import {
  crashedReview,
  printedBoth,
  rowsOf,
  withHandoff,
} from "./account-ledger-fixtures.ts"
import { f1, f2 } from "./account-ledger-sessions.ts"
import type { FakeDirectory } from "./account-state-files.ts"
import { implemented, repository, trees } from "./account-trees.ts"

/** A JSON object's text as its fields. */
const jsonObject = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
)

/** The JSON printout's findings, as plain data. */
const jsonFindings = (text: string) =>
  Effect.map(jsonObject(text), (fields) => fields.findings)

/** The implementer and review 2, which crashed, reporting `handoff`. */
const crashedOver = (handoff: Uint8Array) => [
  ...implemented,
  ...crashedReview(2, trees.implemented, handoff),
  closed(),
]

/** A marked handoff with no findings block. */
const noBlock = utf8("I stopped.\n\nReview incomplete: out of turns\n")

/** A marked handoff whose block does not decode. */
const badBlock = utf8(
  'Review incomplete: out of turns\n\n```json\n[{"id": 1}]\n```\n',
)

/** A marked handoff with a finding. */
const marked = stoppedHandoff([f1])

/**
 * One way review 2's handoff loses its findings: the handoff whose digest
 * the log records, the state and why.
 */
interface LostCase {
  readonly recorded: Uint8Array
  readonly entries: FakeDirectory
  readonly reason: string
}

/** Every way an unusable review's handoff loses its findings. */
const lostCases: ReadonlyArray<LostCase> = [
  {
    recorded: marked,
    entries: {},
    reason: `no regular file at /state/${handoffName(2)}`,
  },
  {
    recorded: marked,
    entries: withHandoff(2, utf8("altered\n")),
    reason: unreadableReasons.changed,
  },
  {
    recorded: noBlock,
    entries: withHandoff(2, noBlock),
    reason: blockReasons.absent,
  },
  {
    recorded: badBlock,
    entries: withHandoff(2, badBlock),
    reason: blockReasons.malformed,
  },
]

/** What the closing line says of one unreadable review. */
const notAll =
  "; 1 review with findings unreadable, so the findings listed may not be all"

describe("tl account's findings from a stopped review's handoff", () => {
  it.effect("lists a stopped review's findings, no correction after it", () =>
    Effect.gen(function* () {
      const handoff = stoppedHandoff([f1, f2])
      const { built } = yield* justifiedOver(
        crashedOver(handoff),
        repository,
        withHandoff(2, handoff),
      )
      expect(rowsOf(built)).toEqual([
        ["op-2:F1", "open"],
        ["op-2:F2", "open"],
      ])
      expect(built.complete).toBe(true)
    }),
  )

  it.effect("gives one unreadable row and exit 3 for a lost handoff", () =>
    Effect.gen(function* () {
      for (const each of lostCases) {
        const events = crashedOver(each.recorded)
        const { built } = yield* justifiedOver(events, repository, each.entries)
        const [row, ...rest] = rowsOf(built)
        expect([each.reason, row?.slice(0, 2), rest]).toEqual([
          each.reason,
          ["op-2", "findings unreadable"],
          [],
        ])
        const reason = row?.[2] ?? ""
        expect([each.reason, reason.startsWith(each.reason)]).toEqual([
          each.reason,
          true,
        ])
        const out = yield* printedBoth(built)
        expect([out.text.status, out.json.status]).toEqual([
          incompleteAccountStatus,
          incompleteAccountStatus,
        ])
        expect(out.text.text).toContain(
          `- review op-2: findings unreadable: ${each.reason}`,
        )
        expect(out.text.text).toContain(notAll)
        expect(yield* jsonFindings(out.json.text)).toEqual([
          { _tag: "LedgerUnreadable", reviewOpId: "op-2", reason },
        ])
        const before = yield* accountBefore(events, repository, each.entries)
        expect(before.complete).toBe(true)
      }
    }),
  )

  it.effect("gives no row for an intact unmarked or empty handoff", () =>
    Effect.gen(function* () {
      const unmarked = stoppedHandoff([f1], "Nothing more to say.")
      for (const handoff of [unmarked, stoppedHandoff([])]) {
        const { built } = yield* justifiedOver(
          crashedOver(handoff),
          repository,
          withHandoff(2, handoff),
        )
        expect(rowsOf(built)).toEqual([])
        expect(built.complete).toBe(true)
        const out = yield* printedBoth(built)
        expect([out.text.status, out.json.status]).toEqual([0, 0])
        expect(out.text.text).toContain(
          "## Findings\n\n- the session's reviews raised no finding",
        )
        expect(yield* jsonFindings(out.json.text)).toEqual([])
      }
    }),
  )
})
