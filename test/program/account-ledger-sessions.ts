// The sessions the disposition tests of `tl account`'s section "Findings"
// share (dogfood-53): a review raising F1 and F2, a correction given a copy
// that answers F1 and leaves F2 out, the ledger read back as rows, and its
// findings' dispositions and severities.
import { Array as Arr, Effect, Schema } from "effect"
import { LedgerFinding } from "../../src/domain/account-ledger.ts"
import type { Account } from "../../src/domain/account.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { closed } from "../features/account-fixtures.ts"
import { finding } from "./account-copy-fixtures.ts"
import { correction } from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import {
  answering,
  holding,
  reviewed,
  rowsOf,
} from "./account-ledger-fixtures.ts"
import { repository, trees } from "./account-trees.ts"

/** The first finding, on review.txt. */
export const f1 = finding("F1", "major", "review.txt")

/** The second finding, on a line of a.txt. */
export const f2 = finding("F2", "minor", "a.txt:9")

/** The copy answering F1 of review 2 and leaving F2 out. */
export const answersF1 = answering(2, [f1])

/** Review 2 of the implemented tree, raising `findings`. */
export const review2 = (findings = [f1, f2]) =>
  reviewed(2, trees.implemented, findings)

/** Correction 3 of review 2, in round 1, given `copy`. */
export const correction3 = (copy = answersF1) =>
  correction(3, 2, trees.implemented, trees.reviewed, 1, copy)

/** The ledger of `events` and a close as rows, `answersF1` in the state. */
export const rowsFor = (events: ReadonlyArray<ProjectEvent>) =>
  Effect.map(
    justifiedOver([...events, closed()], repository, holding(answersF1)),
    ({ built }) => rowsOf(built),
  )

/** The account of `events` and a close, `answersF1` in the state. */
export const builtFor = (events: ReadonlyArray<ProjectEvent>) =>
  Effect.map(
    justifiedOver([...events, closed()], repository, holding(answersF1)),
    ({ built }) => built,
  )

/** An account's findings, unreadable reviews left out. */
const findingsIn = (account: Account) =>
  Arr.filter(account.findings, Schema.is(LedgerFinding))

/** The dispositions of an account's findings, in order. */
export const dispositionsOf = (account: Account) =>
  findingsIn(account).map((each) => each.disposition)

/** The severities of an account's findings, in order. */
export const severitiesOf = (account: Account) =>
  findingsIn(account).map((each) => each.severity)
