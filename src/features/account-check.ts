// The self-check of `tl account` (dogfood-40b1 ruling 2) and its view by
// path. The self-check composes every row's changes, path by path, and
// compares the result with the base-to-final diff at the level of content:
// each path's state before the first row that changed it and after the
// last, as a mode and an object id, never its name alone. A path the rows
// changed and changed back must be absent from the base-to-final diff.
import { Array as Arr, HashMap, Option, Order, Schema, String } from "effect"
import {
  type SelfCheckResult,
  SelfCheckResults,
  TransitionKinds,
} from "../domain/account-vocabularies.ts"
import {
  absentMode,
  AccountLink,
  type AccountRow,
  type PathEntry,
  type PathHistory,
  type PathTransition,
} from "../domain/account.ts"

/** A path's state: its mode and object id; absent when the mode is zeros. */
export interface PathState {
  readonly mode: string
  readonly id: string
}

/** One path's state before and after one change. */
export interface PathStep {
  readonly path: string
  readonly before: PathState
  readonly after: PathState
}

/**
 * A path's composed history: its state before its first change and after
 * its last, and whether each change began where the one before it ended.
 */
interface Composed {
  readonly first: PathState
  readonly last: PathState
  readonly continuous: boolean
}

/** The self-check's result, and the paths whose content did not agree. */
export interface SelfCheck {
  readonly result: SelfCheckResult
  readonly mismatches: ReadonlyArray<string>
}

/** A path, and one row's change of it. */
interface Placed {
  readonly path: string
  readonly entry: PathEntry
}

/** An absent path's state. */
const absent: PathState = { mode: absentMode, id: String.empty }

/**
 * Compares the composition of `links`, every row's changes in row order,
 * with `baseToFinal` (see the module comment): passed when every path
 * agrees, failed with the paths that do not, in path order.
 */
export const selfCheck = (
  links: ReadonlyArray<PathTransition>,
  baseToFinal: ReadonlyArray<PathTransition>,
): SelfCheck => {
  const chain = composed(links)
  const direct = composed(baseToFinal)
  const paths = Arr.sort(
    Arr.dedupe([...HashMap.keys(chain), ...HashMap.keys(direct)]),
    Order.String,
  )
  const mismatches = Arr.filter(
    paths,
    (path) => !agrees(HashMap.get(chain, path), HashMap.get(direct, path)),
  )
  return {
    result: Arr.isReadonlyArrayEmpty(mismatches)
      ? SelfCheckResults.Passed
      : SelfCheckResults.Failed,
    mismatches,
  }
}

/**
 * The paths `rows` changed, ordered by path, each with every row that
 * changed it in row order; a rename is listed under both its paths.
 */
export const pathHistories = (
  rows: ReadonlyArray<AccountRow>,
): ReadonlyArray<PathHistory> =>
  Arr.match(
    Arr.sort(
      Arr.flatMap(rows, rowPlaced),
      Order.mapInput(Order.String, (placed: Placed) => placed.path),
    ),
    {
      onEmpty: () => Arr.empty(),
      onNonEmpty: (placed) =>
        Arr.map(
          Arr.groupWith(placed, (a, b) => a.path === b.path),
          historyOf,
        ),
    },
  )

/**
 * A change's steps: a rename leaves one path and makes another; any other
 * change takes its path from one state to the next.
 */
export const pathSteps = (
  transition: PathTransition,
): ReadonlyArray<PathStep> =>
  transition.kind === TransitionKinds.Renamed
    ? [
        {
          path: transition.fromPath,
          before: fromState(transition),
          after: absent,
        },
        {
          path: transition.toPath,
          before: absent,
          after: toState(transition),
        },
      ]
    : [
        {
          path: transition.toPath,
          before: fromState(transition),
          after: toState(transition),
        },
      ]

/** Each path's composed history over `transitions`, in their order. */
const composed = (
  transitions: ReadonlyArray<PathTransition>,
): HashMap.HashMap<string, Composed> =>
  Arr.reduce(
    Arr.flatMap(transitions, pathSteps),
    HashMap.empty<string, Composed>(),
    composedStep,
  )

/** The histories after one more step of a path. */
const composedStep = (
  histories: HashMap.HashMap<string, Composed>,
  step: PathStep,
): HashMap.HashMap<string, Composed> =>
  HashMap.set(
    histories,
    step.path,
    Option.match(HashMap.get(histories, step.path), {
      onNone: () => ({
        first: step.before,
        last: step.after,
        continuous: true,
      }),
      onSome: (history) => ({
        first: history.first,
        last: step.after,
        continuous: history.continuous && sameState(history.last, step.before),
      }),
    }),
  )

/**
 * Whether the rows' history of a path agrees with the base-to-final diff's:
 * continuous, and either the same first and last state, or, when the diff
 * does not name the path, no net change.
 */
const agrees = (
  chain: Option.Option<Composed>,
  direct: Option.Option<Composed>,
): boolean =>
  Option.match(chain, {
    onNone: () => Option.isNone(direct),
    onSome: (link) =>
      link.continuous &&
      Option.match(direct, {
        onNone: () => sameState(link.first, link.last),
        onSome: (whole) =>
          sameState(link.first, whole.first) &&
          sameState(link.last, whole.last),
      }),
  })

/**
 * Whether two states are one: both absent, or the same mode and the same
 * object id, so a mode-only difference is a difference and a deletion
 * equals a deletion.
 */
export const sameState = (a: PathState, b: PathState): boolean =>
  isAbsent(a) || isAbsent(b)
    ? isAbsent(a) && isAbsent(b)
    : a.mode === b.mode && a.id === b.id

/** Whether a state is absent. */
const isAbsent = (state: PathState): boolean => state.mode === absentMode

/** The state before a change. */
const fromState = (transition: PathTransition): PathState => ({
  mode: transition.fromMode,
  id: transition.fromId,
})

/** The state after a change. */
const toState = (transition: PathTransition): PathState => ({
  mode: transition.toMode,
  id: transition.toId,
})

/** Each path a row changed, with the row's index; none for an exclude row. */
const rowPlaced = (row: AccountRow, index: number): ReadonlyArray<Placed> =>
  Schema.is(AccountLink)(row)
    ? Arr.flatMap(row.transitions, (transition) =>
        Arr.map(pathsOf(transition), (path) => ({
          path,
          entry: { row: index, transition },
        })),
      )
    : Arr.empty()

/** The paths a change names: both of a rename's, one otherwise. */
const pathsOf = (transition: PathTransition): ReadonlyArray<string> =>
  transition.kind === TransitionKinds.Renamed
    ? [transition.fromPath, transition.toPath]
    : [transition.toPath]

/** One path's history from its placed changes, all of that path. */
const historyOf = (placed: Arr.NonEmptyReadonlyArray<Placed>): PathHistory => ({
  path: Arr.headNonEmpty(placed).path,
  entries: Arr.map(placed, (each) => each.entry),
})
