// The trees of the change lists' histories (settlement-history.ts): the
// oracle's points and its list for each move of the current tree, the
// renaming that hands each review the content the session's tree has, and
// the tree a review was handed, each read from the generated contents and
// events alone, never from the code that computes lists.
import { Array as Arr, Match, Option, Schema, Struct } from "effect"
import {
  BackedUp,
  BackUpRequested,
  ChangeRecorded,
  HandoffApproved,
  Intended,
  RetryRequested,
  ReviewChecked,
  SnapshotKept,
  SnapshotTaken,
  StepRetried,
} from "../../src/domain/events.ts"
import type { OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"

/** A point of the oracle: the model's tree, its content, its list. */
export interface ContentPoint {
  readonly raw: Option.Option<Revision>
  readonly content: Option.Option<Revision>
  readonly list: ReadonlyArray<OpId>
}

/**
 * The oracle's list for a move to `content` by the events `mapped`: none
 * for an unknown tree; for a change, the latest list of its content, else
 * the previous one, with the change appended; for a back-up or a retry,
 * the latest list of its content, else none; for an end, the latest list
 * of its content, else the previous one.
 */
export const listAt = (
  points: ReadonlyArray<ContentPoint>,
  content: Option.Option<Revision>,
  mapped: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<OpId> => {
  const previous = Option.match(Arr.last(points), {
    onNone: () => Arr.empty<OpId>(),
    onSome: (point) => point.list,
  })
  const latest = (tree: Revision) =>
    Option.map(
      Arr.findLast(points, (point) => Option.contains(point.content, tree)),
      (point) => point.list,
    )
  const change = Arr.findFirst(mapped, Schema.is(ChangeRecorded))
  const restored = mapped.some(
    (event) => Schema.is(BackedUp)(event) || Schema.is(StepRetried)(event),
  )
  if (Option.isNone(content)) return []
  const tree = content.value
  if (Option.isSome(change))
    return [
      ...Option.getOrElse(latest(tree), () => previous),
      change.value.opId,
    ]
  return restored
    ? Option.getOrElse(latest(tree), () => [])
    : Option.getOrElse(latest(tree), () => previous)
}

/**
 * Renames the tree a review launched in `appended` is handed to
 * `current`, the content the session's tree has, the first time that
 * tree is handed and when the tree is known.
 */
export const handOver = (
  appended: ReadonlyArray<ProjectEvent>,
  handed: Map<string, Revision>,
  current: Option.Option<Revision>,
) => {
  const review = appended.some(
    (event) => Schema.is(Intended)(event) && event.step.role === Roles.Reviewer,
  )
  const approval = appended.find(
    (event): event is HandoffApproved =>
      Schema.is(HandoffApproved)(event) && event.toRole === Roles.Reviewer,
  )
  if (!review || approval === undefined || Option.isNone(current)) return
  if (!handed.has(approval.tree)) handed.set(approval.tree, current.value)
}

/** `event` with every tree renamed by `handed`. */
export const renamed =
  (handed: ReadonlyMap<string, Revision>) =>
  (event: ProjectEvent): ProjectEvent => {
    const m = (tree: Revision) => handed.get(tree) ?? tree
    return Match.value(event).pipe(
      Match.tag(
        "HandoffApproved",
        (e) => new HandoffApproved({ ...fieldsOf(e), tree: m(e.tree) }),
      ),
      Match.tag(
        "SnapshotTaken",
        (e) => new SnapshotTaken({ ...fieldsOf(e), tree: m(e.tree) }),
      ),
      Match.tag(
        "SnapshotKept",
        (e) => new SnapshotKept({ ...fieldsOf(e), tree: m(e.tree) }),
      ),
      Match.tag(
        "RetryRequested",
        (e) => new RetryRequested({ ...fieldsOf(e), tree: m(e.tree) }),
      ),
      Match.tag(
        "BackUpRequested",
        (e) => new BackUpRequested({ ...fieldsOf(e), tree: m(e.tree) }),
      ),
      Match.tag(
        "ChangeRecorded",
        (e) =>
          new ChangeRecorded({ ...fieldsOf(e), from: m(e.from), to: m(e.to) }),
      ),
      Match.tag(
        "ReviewChecked",
        (e) =>
          new ReviewChecked({
            ...fieldsOf(e),
            reviewedTree: m(e.reviewedTree),
            currentTree: m(e.currentTree),
          }),
      ),
      Match.orElse(() => event),
    )
  }

/** An event's fields without its tag, to build a renamed copy. */
const fieldsOf = <A extends { readonly _tag: string }>(
  event: A,
): Omit<A, "_tag"> => Struct.omit(event, ["_tag"])

/**
 * The tree kept at the end of attempt `opId` in `log`, the latest
 * `SnapshotKept(KeptAtEnd)` for it, read from the log alone; none when the
 * end was not kept.
 */
export const keptEndIn = (
  log: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): Option.Option<Revision> =>
  Option.map(
    Arr.findLast(
      log.filter(Schema.is(SnapshotKept)),
      (kept) => Schema.is(KeptAtEnd)(kept.point) && kept.point.opId === opId,
    ),
    (kept) => kept.tree,
  )

/**
 * The tree handed to review `reviewOpId` in `log`: the reviewer's
 * approval right before its `Intended`, read from the log alone.
 */
export const handedTreeIn = (
  log: ReadonlyArray<ProjectEvent>,
  reviewOpId: OpId,
): Option.Option<Revision> =>
  Option.flatMap(
    Arr.findFirstIndex(
      log,
      (event) => Schema.is(Intended)(event) && event.opId === reviewOpId,
    ),
    (index) =>
      Option.map(
        Arr.findLast(
          log.slice(0, index).filter(Schema.is(HandoffApproved)),
          (approval) => approval.toRole === Roles.Reviewer,
        ),
        (approval) => approval.tree,
      ),
  )
