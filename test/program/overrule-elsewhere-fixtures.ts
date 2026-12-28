// Shared sessions and expectations of the tests of `overrule` outside a
// correction (dogfood-55): review 2 raising F1 and F2 and a correction
// whose copy answered F1 and left F2 out, the events `overrule` appends,
// a handoff with two json blocks, another session's review, and the
// ledger's dispositions and refusals read back.
import { expect } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import {
  type LedgerEntry,
  LedgerFinding,
} from "../../src/domain/account-ledger.ts"
import {
  FindingOverruledElsewhere,
  FindingsRecorded,
  ReportRecorded,
  RulingAdded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { SessionId } from "../../src/domain/session.ts"
import { FindingsUnreadable } from "../../src/features/command-rules.ts"
import { overruleText } from "../../src/features/rulings.ts"
import {
  accountSession,
  finish,
  intent,
  op,
} from "../features/account-fixtures.ts"
import { utf8 } from "./account-copy-fixtures.ts"
import { reportOf } from "./account-justify-fixtures.ts"
import { copyName } from "./account-ledger-fixtures.ts"
import {
  answersF1,
  correction3,
  f1,
  f2,
  review2,
} from "./account-ledger-sessions.ts"
import { implemented } from "./account-trees.ts"
import { type Files, refusalsOf } from "./overrule-ledger-run.ts"

/** The owner's note on every overrule here. */
export const note = "Fixed by a logged change."

/** Review 2 and a correction whose copy answered F1 and left F2 out. */
export const leftOut = [...implemented, ...review2(), ...correction3()]

/** The state directory of `leftOut`: the copy. */
export const leftOutFiles: Files = { [copyName(answersF1)]: answersF1 }

/** The ruling `overrule` adds for `finding` of review n, as R`m`. */
export const rulingFor = (n: number, finding: Finding, m = 1) =>
  new RulingAdded({
    sessionId: accountSession,
    rulingId: RulingId.make(`R${String(m)}`),
    text: overruleText(op(n), finding, note),
    supersedes: Option.none(),
  })

/** The overrule elsewhere of `findingId` of review n, citing R`m`. */
export const elsewhereOf = (n: number, findingId: string, m = 1) =>
  new FindingOverruledElsewhere({
    sessionId: accountSession,
    reviewOpId: op(n),
    findingId,
    rulingId: RulingId.make(`R${String(m)}`),
    note,
  })

/** The dispositions of `qualifiedId` among `entries`, in order. */
export const dispositionsOf = (
  entries: ReadonlyArray<LedgerEntry>,
  qualifiedId: string,
) =>
  entries
    .filter(Schema.is(LedgerFinding))
    .filter((entry) => entry.qualifiedId === qualifiedId)
    .map((entry) => entry.disposition)

/** A json block holding `findings`, as a reviewer writes one. */
const blockOf = (findings: ReadonlyArray<Finding>) =>
  "```json\n" +
  JSON.stringify(
    findings.map((each) => ({
      id: each.id,
      severity: each.severity,
      summary: each.summary,
    })),
  ) +
  "\n```\n"

/** Two json blocks, each of which decodes: X1 first, then F1 and F2. */
const twoBlocksText =
  `A draft.\n\n${blockOf([{ ...f1, id: "X1" }])}\n` +
  `The findings.\n\n${blockOf([f1, f2])}`

/** A handoff with two json blocks: X1 first, then F1 and F2. */
export const twoBlocks = utf8(twoBlocksText)

/**
 * A stopped review's handoff, marked as `stoppedHandoff` marks one, with
 * the same two blocks: the ledger reads a marked handoff's one block and
 * refuses more (dogfood-39 ruling 3), where the legacy decoder would take
 * the last.
 */
export const markedTwoBlocks = utf8(
  `I could not finish.\n\nReview incomplete: ran out of turns\n\n` +
    twoBlocksText,
)

/** A handoff whose one block does not decode. */
export const brokenBlock = utf8("No block decodes.\n\n```json\n[{]\n```\n")

/** Whether a refusal is `FindingsUnreadable`. */
const isUnreadable = (refusal: unknown): refusal is FindingsUnreadable =>
  Schema.is(FindingsUnreadable)(refusal)

/**
 * The reasons of the `FindingsUnreadable` refusals `result` failed with,
 * each checked to name review 2 and F2.
 */
export const unreadableReasons = (result: Result.Result<unknown, unknown>) =>
  refusalsOf(result)
    .filter(isUnreadable)
    .map((refusal) => {
      expect([refusal.reviewOpId, refusal.findingId]).toEqual([op(2), "F2"])
      return refusal.reason
    })

/** Review n's report's fields, its handoff never read. */
const reportFields = (n: number) => {
  const report = reportOf(n, utf8("Reviewed.\n"))
  return {
    opId: report.opId,
    role: report.role,
    rawPath: report.rawPath,
    rawSha256: report.rawSha256,
    handoffPath: report.handoffPath,
    handoffSha256: report.handoffSha256,
  }
}

/** Another session's review n: its report and its findings, F1. */
export const otherSessionReview = (n: number) => {
  const sessionId = SessionId.make("s-other")
  return [
    intent(n, Roles.Reviewer),
    finish(n),
    new ReportRecorded({ ...reportFields(n), sessionId }),
    new FindingsRecorded({ sessionId, reviewOpId: op(n), findings: [f1] }),
  ]
}
