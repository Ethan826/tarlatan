// The check gate of `review` and `close --finished` (shared session record
// design, section 5; dogfood-27 rulings 1 and 2): with a `checks` block
// configured, the session's current tree needs a completed check (one that
// reads `Passed` or `Failed`; one whose command timed out reads
// `NotRun(TimedOut)` and does not count, dogfood-35) or a waiver of this
// session on that very tree. Results are
// keyed by tree, so a back-up or a retry to a checked tree passes with no
// new check (design section 9), a later `NotRun` on the tree takes nothing
// away, and a changed configuration voids nothing. The gate reads the log
// and the configuration alone, so Program judges it in the log phase.
import { Array as Arr, Option } from "effect"
import {
  CloseKinds,
  type SessionClose,
  type SessionId,
} from "../domain/session.ts"
import type { Revision } from "../domain/ids.ts"
import type { OpenSession } from "../domain/session-state.ts"
import { isCompleted } from "./check-admission.ts"
import { type CheckItem, isWaiver } from "./check-record.ts"
import { CheckRequired } from "./command-refusals-check.ts"
import type { Refusal } from "./command-refusals.ts"
import type { Rule } from "./command-checks.ts"
import { openSessionOf } from "./session-phases.ts"

/**
 * The gate (dogfood-27 ruling 1): `CheckRequired` naming the current tree
 * when `checks` is configured, a session is open with a known current tree,
 * and no item of `checks.checkFacts.items` is a completed check or a waiver
 * of that session on that tree. A `NotRun`, an interrupted check and a
 * check in progress do not count, and neither does a check or waiver of
 * another tree or another session (P4). It judges nothing with no session
 * or no current tree, where the state rule or `CurrentTreeUnknown`
 * refuses, and nothing without `checks`, whatever the log holds.
 */
export const onCheckedTree: Rule = (state, checks) =>
  checks.checkFacts.configured
    ? Option.match(openSessionOf(state), {
        onNone: () => Arr.empty(),
        onSome: (session) => gateOn(session, checks.checkFacts.items),
      })
    : Arr.empty()

/**
 * {@link onCheckedTree} for `review`, judged beside its state rule in every
 * state (correction finding F1): a review refused for its state on an
 * unchecked tree reports `CheckRequired` too.
 */
export const reviewChecked: Rule = onCheckedTree

/**
 * {@link onCheckedTree} for a finished close, judged beside its state rule
 * in every state (correction finding F1), so `close --finished` right after
 * `implement` reports `WrongState` and `CheckRequired`; nothing for any
 * other kind of close, which is never gated (dogfood-27 ruling 1).
 */
export const closeChecked =
  (close: SessionClose): Rule =>
  (state, checks) =>
    close.how === CloseKinds.Finished
      ? onCheckedTree(state, checks)
      : Arr.empty()

/**
 * Whether `items` hold a completed check or a waiver of session
 * `sessionId` on `tree`: the gate's own test (P2 and P4).
 */
export const satisfiedOn = (
  sessionId: SessionId,
  tree: Revision,
  items: ReadonlyArray<CheckItem>,
): boolean => Arr.some(items, satisfies(sessionId, tree))

/** The gate's reasons for `session`'s current tree, none when unknown. */
const gateOn = (
  session: OpenSession,
  items: ReadonlyArray<CheckItem>,
): ReadonlyArray<Refusal> =>
  Option.match(session.currentTree, {
    onNone: () => Arr.empty(),
    onSome: (tree) =>
      satisfiedOn(session.opened.sessionId, tree, items)
        ? Arr.empty()
        : [new CheckRequired({ tree })],
  })

/** Whether an item is a completed check or waiver of the session on a tree. */
const satisfies =
  (sessionId: SessionId, tree: Revision) =>
  (item: CheckItem): boolean =>
    isWaiver(item)
      ? item.sessionId === sessionId && item.tree === tree
      : item.intended.sessionId === sessionId &&
        item.intended.tree === tree &&
        isCompleted(item)
