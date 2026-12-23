// The layout rules (batch review B05): over canonical paths, the state
// directory and the supervisor worktree lie outside the owner's checkout,
// the owner's checkout lies outside the supervisor worktree, and the state
// directory and the ledger lie outside the supervisor worktree. "Outside"
// means neither the same path nor below it, compared by whole path
// components.
import { Array as Arr, Result, String } from "effect"
import { type CanonicalLayout, LayoutRefused } from "../domain/layout.ts"

/**
 * The layout without the ledger's directory: the paths a command that never
 * opens the shared ledger uses (`tl change`, dogfood-22 owner ruling 10).
 */
export type LedgerlessLayout = Omit<CanonicalLayout, "ledgerDir">

/**
 * One rule over the paths named by `Key`: a path that must lie outside a
 * directory, and how the reason reads.
 */
interface OutsideRule<Key extends string = keyof CanonicalLayout> {
  readonly inner: Key
  readonly outer: Key
  readonly reason: string
}

/** The rules that do not name the ledger's directory, in refusal order. */
const ledgerlessRules: ReadonlyArray<OutsideRule<keyof LedgerlessLayout>> = [
  {
    inner: "stateDir",
    outer: "ownerCheckout",
    reason: "the state directory is inside the owner's checkout",
  },
  {
    inner: "supervisor",
    outer: "ownerCheckout",
    reason: "the supervisor worktree is inside the owner's checkout",
  },
  {
    inner: "ownerCheckout",
    outer: "supervisor",
    reason: "the owner's checkout is inside the supervisor worktree",
  },
  {
    inner: "stateDir",
    outer: "supervisor",
    reason: "the state directory is inside the supervisor worktree",
  },
]

/** Every layout rule, in the order the refusal lists them. */
const outsideRules: ReadonlyArray<OutsideRule> = [
  ...ledgerlessRules,
  {
    inner: "ledgerDir",
    outer: "supervisor",
    reason: "the ledger directory is inside the supervisor worktree",
  },
]

/**
 * Passes a layout that keeps every rule; otherwise fails with
 * {@link LayoutRefused} naming each broken rule with both paths.
 */
export const checkLayout = (
  layout: CanonicalLayout,
): Result.Result<void, LayoutRefused> =>
  refusalOf(Arr.flatMap(outsideRules, brokenRule(layout)))

/**
 * {@link checkLayout} for a command that never opens the shared ledger:
 * every rule but the one about the ledger's directory, whose path such a
 * command neither resolves nor uses (dogfood-22 owner ruling 10, F18).
 */
export const checkLedgerlessLayout = (
  layout: LedgerlessLayout,
): Result.Result<void, LayoutRefused> =>
  refusalOf(Arr.flatMap(ledgerlessRules, brokenRule(layout)))

/**
 * Whether `path` is `directory` or lies below it, by whole components:
 * `/a/bc` is not below `/a/b`. Every path is below `/`.
 */
export const isWithin = (path: string, directory: string): boolean =>
  path === directory ||
  String.startsWith(
    String.endsWith("/")(directory) ? directory : `${directory}/`,
  )(path)

/** Passes with no broken rule, else `LayoutRefused` naming each. */
const refusalOf = (
  reasons: ReadonlyArray<string>,
): Result.Result<void, LayoutRefused> =>
  Arr.match(reasons, {
    onEmpty: () => Result.void,
    onNonEmpty: (broken) => Result.fail(new LayoutRefused({ reasons: broken })),
  })

/**
 * A rule's reason with both paths when the layout breaks it, nothing otherwise.
 */
const brokenRule =
  <Key extends string>(layout: Readonly<Record<Key, string>>) =>
  (rule: OutsideRule<Key>): ReadonlyArray<string> =>
    isWithin(layout[rule.inner], layout[rule.outer])
      ? [
          String.ReducerConcat.combineAll([
            `${rule.reason}: ${layout[rule.inner]} is within `,
            layout[rule.outer],
          ]),
        ]
      : Arr.empty()
