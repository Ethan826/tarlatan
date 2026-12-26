// Sessions for the tests of `tl account`'s section "Findings" (dogfood-53):
// reviews that leave a report, as production appends them (usable with
// their `FindingsRecorded`, from before that event with none, or unusable
// with a handoff), corrections usable or not, back-ups, the state
// directory holding copies and handoffs, the ledger of an account read
// back as rows of plain data, and the account printed both ways.
import { Effect, Match, Option } from "effect"
import type { LedgerEntry } from "../../src/domain/account-ledger.ts"
import type { Account } from "../../src/domain/account.ts"
import { Finished } from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import type { Revision } from "../../src/domain/ids.ts"
import { Crashed } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import { accountPrinted } from "../../src/facade/cli-print.ts"
import { dispositionWords } from "../../src/format/account-ledger.ts"
import {
  accountSession,
  atEnd,
  atStart,
  backedUp,
  backUpRequested,
  finish,
  intent,
  op,
} from "../features/account-fixtures.ts"
import {
  contractCopy,
  digestOf,
  section,
  utf8,
} from "./account-copy-fixtures.ts"
import {
  approved,
  findingsOf,
  handoffName,
  reportOf,
  stoppedReview,
} from "./account-justify-fixtures.ts"
import type { FakeDirectory } from "./account-state-files.ts"

/** What a recorded review's handoff holds; never read. */
const recordedHandoff = utf8("Reviewed.\n")

/** Attempt n's finish as `Crashed`: unusable for every role. */
export const crashed = (n: number) =>
  new Finished({
    opId: op(n),
    outcome: new Crashed({ signal: "SIGKILL" }),
    endedAt: 1,
  })

/**
 * Review n of `tree`, usable, as production appends it: its report and
 * its `FindingsRecorded` of `findings` in batch F.
 */
export const reviewed = (
  n: number,
  tree: Revision,
  findings: ReadonlyArray<Finding>,
): ReadonlyArray<ProjectEvent> => [
  intent(n, Roles.Reviewer),
  atStart(n, tree),
  finish(n),
  reportOf(n, recordedHandoff),
  findingsOf(n, findings),
  atEnd(n, tree),
]

/**
 * Review n of `tree` from before `FindingsRecorded`: usable, its report
 * naming `handoff`, and no record.
 */
export const legacyReview = (n: number, tree: Revision, handoff: Uint8Array) =>
  stoppedReview(n, tree, tree, handoff)

/** Review n of `tree` that crashed, its report naming `handoff`. */
export const crashedReview = (
  n: number,
  tree: Revision,
  handoff: Uint8Array,
): ReadonlyArray<ProjectEvent> => [
  intent(n, Roles.Reviewer),
  atStart(n, tree),
  crashed(n),
  reportOf(n, handoff),
  atEnd(n, tree),
]

/**
 * Correction n of review `reviewedBy` in `round`, from `start` to `end`,
 * approved with `copy`, that crashed.
 */
export const crashedCorrection = (
  n: number,
  reviewedBy: number,
  start: Revision,
  end: Revision,
  round: number,
  copy: Uint8Array,
): ReadonlyArray<ProjectEvent> => [
  approved(reviewedBy, start, Option.some(digestOf(copy))),
  intent(n, Roles.Corrector, round),
  atStart(n, start),
  crashed(n),
  atEnd(n, end),
]

/** A completed back-up to attempt n, whose tree is `tree`. */
export const backUpTo = (n: number, tree: Revision) => [
  backUpRequested(n, tree),
  backedUp(n),
]

/** A copy that keeps the contract, answering `findings` of review n. */
export const answering = (n: number, findings: ReadonlyArray<Finding>) =>
  contractCopy(findings.map((each) => section(op(n), each)))

/** Where a copy with `bytes` is kept. */
export const copyName = (bytes: Uint8Array) =>
  `s-acct.${digestOf(bytes)}.findings.md`

/** The state directory holding `copies`, each under its digest's name. */
export const holding = (...copies: ReadonlyArray<Uint8Array>): FakeDirectory =>
  Object.fromEntries(copies.map((bytes) => [copyName(bytes), bytes]))

/** The state directory holding review n's handoff `bytes`. */
export const withHandoff = (n: number, bytes: Uint8Array): FakeDirectory => ({
  [handoffName(n)]: bytes,
})

/** One ledger entry as plain data: id and words, or the unreadable row. */
export const rowOf = (entry: LedgerEntry): ReadonlyArray<string> =>
  Match.valueTags(entry, {
    LedgerFinding: (finding) => [
      finding.qualifiedId,
      dispositionWords(finding.disposition),
    ],
    LedgerUnreadable: (unreadable) => [
      unreadable.reviewOpId,
      "findings unreadable",
      unreadable.reason,
    ],
  })

/** An account's ledger as plain rows. */
export const rowsOf = (account: Account) => account.findings.map(rowOf)

/** The account printed as Markdown and as JSON, with their statuses. */
export const printedBoth = (built: Account) =>
  Effect.all({
    text: accountPrinted(
      new ShowAccount({ session: Option.some(accountSession), json: false }),
      Effect.succeed(built),
    ),
    json: accountPrinted(
      new ShowAccount({ session: Option.some(accountSession), json: true }),
      Effect.succeed(built),
    ),
  })
