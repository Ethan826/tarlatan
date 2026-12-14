// The made-up trees and the constructed session of `tl account`'s tests
// (dogfood-40b1): a base, the tree kept at open with work present, an
// implementer, a review that ends on another tree, a logged change from
// the chain's tree, a correction, and a review whose start differs from
// the correction's end (an unlogged gap) and which changes nothing.
import { Option, Schema } from "effect"
import { AccountLink, type Account, AtEvent } from "../../src/domain/account.ts"
import { LogPosition, type SessionOpened } from "../../src/domain/events.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  atOpen,
  attempt,
  base,
  change,
  closed,
  op,
  opened,
  treeOf,
} from "../features/account-fixtures.ts"
import { file, type Tree } from "./account-fake-git.ts"

/** The trees of the constructed session, by the step that made each. */
export const trees = {
  open: treeOf("1"),
  implemented: treeOf("2"),
  reviewed: treeOf("3"),
  changed: treeOf("4"),
  corrected: treeOf("5"),
  gap: treeOf("6"),
}

const baseTree: Tree = { "a.txt": file("a") }
const openTree: Tree = { ...baseTree, "wip.txt": file("1") }
const implementedTree: Tree = { ...openTree, "a.txt": file("2") }
const reviewedTree: Tree = { ...implementedTree, "review.txt": file("3") }
const changedTree: Tree = { ...reviewedTree, "a.txt": file("4") }
const correctedTree: Tree = { ...changedTree, "b.txt": file("5") }
const gapTree: Tree = { ...correctedTree, "c.txt": file("6") }

/** The made-up repository: each tree id and its tree, the base included. */
export const repository: Readonly<Record<string, Tree>> = {
  [base]: baseTree,
  [trees.open]: openTree,
  [trees.implemented]: implementedTree,
  [trees.reviewed]: reviewedTree,
  [trees.changed]: changedTree,
  [trees.corrected]: correctedTree,
  [trees.gap]: gapTree,
}

/** A tree id for each of the constructed session's trees. */
export type Trees = { readonly [Name in keyof typeof trees]: Revision }

/**
 * The opening `open`, the tree kept at open and the implementer over
 * `made`: positions 1-6.
 */
export const implementedOver = (
  open: SessionOpened,
  made: Trees,
): ReadonlyArray<ProjectEvent> => [
  open,
  atOpen(made.open),
  ...attempt(1, Roles.Implementer, made.open, made.implemented),
]

/**
 * The constructed session over `made`, opened by `open`: positions 1 to
 * 21 (see the module comment).
 */
export const constructedOver = (
  open: SessionOpened,
  made: Trees,
): ReadonlyArray<ProjectEvent> => [
  ...implementedOver(open, made),
  ...attempt(2, Roles.Reviewer, made.implemented, made.reviewed),
  ...change(3, made.reviewed, made.changed),
  ...attempt(4, Roles.Corrector, made.changed, made.corrected, 1),
  ...attempt(5, Roles.Reviewer, made.gap, made.gap),
  closed(),
]

/** The opening, the tree kept at open and the implementer: positions 1-6. */
export const implemented = implementedOver(opened(), trees)

/** The constructed session, positions 1 to 21 (see the module comment). */
export const constructed = constructedOver(opened(), trees)

/** Where the walk stopped: the event at `position`, of operation `n`. */
export const at = (position: number, n?: number) =>
  new AtEvent({
    position: LogPosition.make(position),
    opId: n === undefined ? Option.none() : Option.some(op(n)),
  })

/** Each row as its kind, position and operation, none for no operation. */
export const rowsOf = (account: Account) =>
  account.rows.map((row) => [
    row.kind,
    row.position,
    Schema.is(AccountLink)(row) ? Option.getOrNull(row.opId) : null,
  ])

/** Each link's trees, from and to; null for an exclude-rules row. */
export const linkTreesOf = (account: Account) =>
  account.rows.map((row) =>
    Schema.is(AccountLink)(row) ? [row.fromTree, row.toTree] : null,
  )

/** Each link's round, null for none or for an exclude-rules row. */
export const roundsOf = (account: Account) =>
  account.rows.map((row) =>
    Schema.is(AccountLink)(row) ? Option.getOrNull(row.round) : null,
  )

/** Each path with the indexes of the rows that changed it. */
export const pathRowsOf = (account: Account) =>
  account.paths.map((history) => [
    history.path,
    history.entries.map((entry) => entry.row),
  ])

/** The stop as its reason and where it is, or null. */
export const stopOf = (account: Account) =>
  Option.getOrNull(
    Option.map(account.stop, (stop) => [stop.reason, stop.where]),
  )
