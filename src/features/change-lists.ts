// The change lists of a session (dogfood-56 ruling 8): which logged
// changes each tree includes, computed from the log alone by one
// principle, that a tree the session returns to has the list it last had.
// The run keeps the last list of every tree that has been current in the
// session, on any line, and the current change list, stepped beside the
// current tree (session-current-tree.ts) so that an event the line does not
// accept leaves every list as it was. It also keeps each attempt's list at
// its `Intended`, the session's settlements and the findings overruled,
// which settlement-states.ts judges once the fold ends. Pure and total.
import {
  Array as Arr,
  HashMap,
  HashSet,
  Match,
  Option,
  Predicate,
  Schema,
} from "effect"
import {
  ChangeRecorded,
  type FindingOverruled,
  type FindingOverruledElsewhere,
  type FindingSettled,
  type SnapshotKept,
} from "../domain/events.ts"
import { qualifiedFindingId } from "../domain/findings.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { treeMoveOf, type TreeSource } from "./session-current-tree.ts"
import { names, type OpenRunning } from "./session-running.ts"

/**
 * An implementation's or a correction's usable end moved the current
 * tree to that attempt's end, which its `SnapshotKept(KeptAtEnd)`, later
 * in the same batch, resolves; `carried` is the current change list
 * before that end.
 */
export interface PendingEnd {
  readonly opId: OpId
  readonly carried: ReadonlyArray<OpId>
}

/**
 * The run of the change lists: the last list of each tree that has been
 * current, the current change list, an end not yet resolved, each
 * attempt's current change list at its `Intended`, the settlements in log
 * order, and the qualified ids overruled by an overrule of either kind.
 */
export interface ChangeListRun {
  readonly lists: HashMap.HashMap<Revision, ReadonlyArray<OpId>>
  readonly current: ReadonlyArray<OpId>
  readonly pendingEnd: Option.Option<PendingEnd>
  readonly atLaunch: HashMap.HashMap<OpId, ReadonlyArray<OpId>>
  readonly settled: ReadonlyArray<FindingSettled>
  readonly overruled: HashSet.HashSet<string>
}

/**
 * The run when a session opens: no tree has a list yet, and the current
 * change list is empty until the opening tree is kept.
 */
export const noChangeLists = (): ChangeListRun => ({
  lists: HashMap.empty(),
  current: Arr.empty(),
  pendingEnd: Option.none(),
  atLaunch: HashMap.empty(),
  settled: Arr.empty(),
  overruled: HashSet.empty(),
})

/**
 * The run of the open session `open` after `event`, read with the line,
 * the hold and the current tree as they were before it: first where the
 * event moves the current tree, then what it records.
 */
export const changeListStep = (
  open: OpenRunning,
  event: ProjectEvent,
): ChangeListRun =>
  recordedBy(
    open,
    Option.match(treeMoveOf(open, event), {
      onNone: () => open.changeLists,
      onSome: (source) => movedTo(open.changeLists, event, source),
    }),
    event,
  )

/**
 * The run after the current tree moved to `source`: a change takes the
 * last list of its `to`, else the current change list, and appends
 * itself; a back-up or a retry takes the last list of its tree, else an
 * empty one, never the current change list; an end waits for its kept
 * tree, the list empty meanwhile; an unknown tree has an empty list.
 */
const movedTo = (
  run: ChangeListRun,
  event: ProjectEvent,
  source: TreeSource,
): ChangeListRun =>
  Match.valueTags(source, {
    FromTree: (known) =>
      Schema.is(ChangeRecorded)(event)
        ? changedTo(run, known.tree, event.opId)
        : withList(run, known.tree, lastList(run, known.tree, Arr.empty())),
    FromEnd: (end) => ({
      ...run,
      current: Arr.empty(),
      pendingEnd: Option.some({ opId: end.opId, carried: run.current }),
    }),
    FromUnknown: () => emptied(run),
    FromOpen: () => emptied(run),
  })

/** A change `opId` logged to `tree` (ruling 8, the second case). */
const changedTo = (
  run: ChangeListRun,
  tree: Revision,
  opId: OpId,
): ChangeListRun =>
  withList(run, tree, Arr.append(lastList(run, tree, run.current), opId))

/** The last list of `tree`, or `otherwise` when it has none. */
const lastList = (
  run: ChangeListRun,
  tree: Revision,
  otherwise: ReadonlyArray<OpId>,
): ReadonlyArray<OpId> =>
  Option.getOrElse(HashMap.get(run.lists, tree), () => otherwise)

/** `tree` current with `list`, which is now its last list. */
const withList = (
  run: ChangeListRun,
  tree: Revision,
  list: ReadonlyArray<OpId>,
): ChangeListRun => ({
  ...run,
  lists: HashMap.set(run.lists, tree, list),
  current: list,
  pendingEnd: Option.none(),
})

/** The current tree unknown: the current change list is empty. */
const emptied = (run: ChangeListRun): ChangeListRun => ({
  ...run,
  current: Arr.empty(),
  pendingEnd: Option.none(),
})

/**
 * What `event` records in `run`: a kept tree of the session that makes
 * the opening or a pending end known, an attempt's list at its
 * `Intended`, a settlement, or an overrule of either kind; any other
 * event, and another session's, records nothing.
 */
const recordedBy = (
  open: OpenRunning,
  run: ChangeListRun,
  event: ProjectEvent,
): ChangeListRun =>
  Match.value(event).pipe(
    Match.tag("SnapshotKept", (kept) =>
      names(open, kept.sessionId) ? keptIn(open, run, kept) : run,
    ),
    Match.tag("Intended", (intent) => ({
      ...run,
      atLaunch: HashMap.set(run.atLaunch, intent.opId, run.current),
    })),
    Match.tag("FindingSettled", (settled) =>
      names(open, settled.sessionId)
        ? { ...run, settled: Arr.append(run.settled, settled) }
        : run,
    ),
    Match.tag("FindingOverruled", "FindingOverruledElsewhere", (overrule) =>
      names(open, overrule.sessionId) ? withOverrule(run, overrule) : run,
    ),
    Match.orElse(() => run),
  )

/** `run` with the finding `overrule` names overruled. */
const withOverrule = (
  run: ChangeListRun,
  overrule: FindingOverruled | FindingOverruledElsewhere,
): ChangeListRun => ({
  ...run,
  overruled: HashSet.add(
    run.overruled,
    qualifiedFindingId(overrule.reviewOpId, overrule.findingId),
  ),
})

/**
 * A kept tree of the session: the opening tree, while it is current, has
 * the empty list or the one it last had; a pending end's tree takes its
 * last list, else the list carried from before the end. Any other kept
 * tree, an end no move awaits among them, makes nothing current.
 */
const keptIn = (
  open: OpenRunning,
  run: ChangeListRun,
  kept: SnapshotKept,
): ChangeListRun =>
  Match.valueTags(kept.point, {
    KeptAtOpen: () =>
      Predicate.isTagged(open.currentTree, "FromOpen")
        ? withList(run, kept.tree, lastList(run, kept.tree, Arr.empty()))
        : run,
    KeptAtEnd: (end) =>
      Option.match(
        Option.filter(run.pendingEnd, (pending) => pending.opId === end.opId),
        {
          onNone: () => run,
          onSome: (pending) =>
            withList(run, kept.tree, lastList(run, kept.tree, pending.carried)),
        },
      ),
    KeptAtStart: () => run,
    KeptAtChange: () => run,
  })
