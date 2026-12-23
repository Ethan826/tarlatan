// The paragraph after each brief's first: what the reviewer reviews and
// against which baseline, and what the corrector corrects and which tree
// the findings were made against. Apart from brief.ts so that module stays
// within its length.
import { Array, Option, String } from "effect"
import type { Revision } from "../domain/ids.ts"
import { allInTree, type CorrectionChanges } from "./brief-changes.ts"
import type { SinceLast } from "./brief-since.ts"

/** The review's opening: the whole tree's, or the since-last scope's. */
export const scopeOf = (
  tree: Revision,
  base: Revision,
  sinceLast: SinceLast | undefined,
) =>
  Option.match(Option.fromNullishOr(sinceLast), {
    onNone: () => reviewScope(tree, base),
    onSome: (since) => sinceLastScope(tree, since.sinceTree, base),
  })

/**
 * The correction's opening: as before when the tree holds no change logged
 * since the review, as with none logged or after a back-up to the review
 * (finding F3 of review mxdipt2p-ex8mkr); otherwise that the owner's
 * findings were made against the reviewed tree `reviewed` and the tree also
 * holds the changes listed below (dogfood-25 owner ruling 5), or, when it
 * holds only some of them, the ones marked as held.
 */
export const correctionScope = (
  tree: Revision,
  reviewed: Revision | undefined,
  logged: CorrectionChanges | undefined,
) =>
  Option.match(
    Option.filter(
      Option.all({
        findingsTree: Option.fromNullishOr(reviewed),
        given: Option.fromNullishOr(logged),
      }),
      ({ given }) => Array.isReadonlyArrayNonEmpty(given.inTree),
    ),
    {
      onNone: () => correctScope(tree),
      onSome: ({ findingsTree, given }) =>
        allInTree(given)
          ? changedScope(tree, findingsTree)
          : partlyChangedScope(tree, findingsTree),
    },
  )

/** What the reviewer reviews, against what, and that it changes nothing. */
const reviewScope = (tree: Revision, base: Revision) =>
  String.ReducerConcat.combineAll([
    `You review tree ${tree}, a snapshot of the working directory, against\n`,
    `base revision ${base}. The working directory holds that tree. Do not\n`,
    "change anything in it.",
  ])

/**
 * A scoped review's opening (dogfood-23 review finding F1): the review
 * covers the changes since the last review's tree `sinceTree`, and the
 * paths changed against the session's `base` stay only as context, so the
 * brief names one baseline. It names the tree the working directory holds,
 * `tree`, outright, so that it cannot be read as `sinceTree` (correction
 * finding F1).
 */
const sinceLastScope = (tree: Revision, sinceTree: Revision, base: Revision) =>
  String.ReducerConcat.combineAll([
    `You review tree ${tree}, a snapshot of the working directory, for the\n`,
    `changes since the last review, which was given tree ${sinceTree}.\n`,
    `The working directory holds tree ${tree}, not the last review's.\n`,
    "Do not change anything in it.\n",
    '"Since the last review" below lists those changes and the findings in\n',
    `play. The changed paths against base revision ${base} are context:\n`,
    "they show what the session as a whole has changed.",
  ])

/** What the corrector corrects. */
const correctScope = (tree: Revision) =>
  String.ReducerConcat.combineAll([
    `You correct tree ${tree}. The working directory holds that tree, and\n`,
    "the owner's findings below were made against it.",
  ])

/** The correction's opening after changes logged since the review. */
const changedScope = (tree: Revision, reviewed: Revision) =>
  String.ReducerConcat.combineAll([
    `You correct tree ${tree}. The working directory holds that tree.\n`,
    `The owner's findings below were made against the reviewed tree\n`,
    `${reviewed}; tree ${tree} also holds the changes logged since the\n`,
    'review, listed below under "Changes logged since the review".',
  ])

/**
 * The correction's opening when the tree holds only some of the changes
 * logged since the review (finding F3 of review mxdipt2p-ex8mkr): it names
 * those, and claims nothing of the others (finding F2 of review
 * mxdjoba3-z7tiuj).
 */
const partlyChangedScope = (tree: Revision, reviewed: Revision) =>
  String.ReducerConcat.combineAll([
    `You correct tree ${tree}. The working directory holds that tree.\n`,
    `The owner's findings below were made against the reviewed tree\n`,
    `${reviewed}; tree ${tree} also holds the changes marked as held under\n`,
    '"Changes logged since the review" below.',
  ])
