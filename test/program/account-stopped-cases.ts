// The session of `tl account`'s stopped-review tests (dogfood-40b2 ruling
// 2): an implementer, a review its reviewer stopped, whose handoff reports
// two findings, and a correction given a copy that answers one; the state
// directory holding the handoff, the copy and the editable
// incomplete-findings file, which the owner extended with a third id.
import { Effect, Option } from "effect"
import type { Account } from "../../src/domain/account.ts"
import type { Finding } from "../../src/domain/findings.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import { accountPrinted } from "../../src/facade/cli-print.ts"
import {
  accountSession,
  atOpen,
  attempt,
  closed,
  op,
  opened,
} from "../features/account-fixtures.ts"
import {
  contractCopy,
  digestOf,
  finding,
  section,
} from "./account-copy-fixtures.ts"
import {
  correction,
  handoffName,
  stoppedHandoff,
  stoppedReview,
} from "./account-justify-fixtures.ts"
import type { FakeDirectory } from "./account-state-files.ts"
import { trees } from "./account-trees.ts"

/** The finding the correction answers, on review.txt. */
export const f1 = finding("F1", "major", "review.txt")

/** The finding it leaves out, on a line of a.txt. */
export const f2 = finding("F2", "minor", "a.txt:9")

/** The finding the owner added to the editable copy. */
export const f9 = finding("F9", "major")

/** The stopped review's handoff, reporting F1 and F2. */
export const handoff = stoppedHandoff([f1, f2])

/** The copy the correction was given: F1 only. */
export const copy = contractCopy([section(op(2), f1)])

/** Where a copy with `bytes` is kept. */
export const copyNameOf = (bytes: Uint8Array) =>
  `s-acct.op-2.${digestOf(bytes)}.findings.md`

/** The editable incomplete-findings file, which the owner extended. */
const editable = contractCopy([
  section(op(2), f1),
  section(op(2), f2),
  section(op(2), f9),
])

/** The implementer: positions 1-6. */
export const implementer = [
  opened(),
  atOpen(trees.open),
  ...attempt(1, Roles.Implementer, trees.open, trees.implemented),
]

/**
 * The implementer, the review stopped with `reported` as its handoff
 * (7-11), and the correction given `given` (12-16), adding review.txt.
 */
export const sessionWith = (
  reported: Uint8Array,
  given: Uint8Array,
): ReadonlyArray<ProjectEvent> => [
  ...implementer,
  ...stoppedReview(2, trees.implemented, trees.implemented, reported),
  ...correction(3, 2, trees.implemented, trees.reviewed, 1, given),
  closed(),
]

/** The state directory: the handoff, the copy, the editable file. */
export const stateWith = (
  reported: Uint8Array,
  given: Uint8Array,
): FakeDirectory => ({
  [handoffName(2)]: reported,
  [copyNameOf(given)]: given,
  "s-acct.op-2.incomplete-findings.md": editable,
})

/** A finding of review 2 as shown, answered by round 1 or left out. */
export const shown = (each: Finding, path: string, answered: boolean) => ({
  qualifiedId: `op-2:${each.id}`,
  severity: each.severity,
  path: Option.some(path),
  edited: Option.none(),
  answeredBy: answered ? Option.some(1) : Option.none(),
  overruled: Option.none(),
  namedBy: [],
})

/** `built` printed as Markdown, with its status. */
export const printedOf = (built: Account) =>
  accountPrinted(
    new ShowAccount({ session: Option.some(accountSession), json: false }),
    Effect.succeed(built),
  )
