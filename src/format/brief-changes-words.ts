// The words of the briefs' sections on logged changes (brief-changes.ts;
// dogfood-25 owner rulings 5 and 14): each section's introduction, and what
// it says of one change, which tree holds it or that none is known to
// (findings F1 and F2 of review mxdjoba3-z7tiuj, F3 of review
// mxdipt2p-ex8mkr). Apart from brief-changes.ts so that module stays within
// its length.
import { String } from "effect"
import type { Revision } from "../domain/ids.ts"

/**
 * What the review brief says before the changes: they are not the agent's
 * work, and each says which tree holds it (finding F1 of review
 * mxdjoba3-z7tiuj), with what holding means.
 */
export const reviewIntroduction = String.ReducerConcat.combineAll([
  "The owner or the coordinator made these edits between steps and logged\n",
  "them with `tl change`, in this order. They are not the agent's work.\n",
  "Each says which tree holds it: this tree, or the tree the agent's last\n",
  "step started from. A tree holds a change when it is the tree the change\n",
  "produced, or a chain of logged changes through the change reaches it.",
])

/**
 * What the correction brief says before the changes: they are the
 * session's history since the review, each says whether `tree` holds it,
 * with what holding means, and the corrector keeps those it holds.
 */
export const correctionIntroduction = (tree: Revision): string =>
  String.ReducerConcat.combineAll(correctionIntroductionParts(tree))

/**
 * The parts of {@link correctionIntroduction}, in order, one line of the
 * text each.
 */
const correctionIntroductionParts = (tree: Revision): ReadonlyArray<string> => [
  "The owner or the coordinator made these edits after the review and\n",
  "logged them with `tl change`, in this order. Each says whether tree\n",
  `${tree} holds it: whether it is the tree the change produced, or a chain\n`,
  "of logged changes from the reviewed tree through the change reaches\n",
  "it. Keep the changes it holds: do not undo them.",
]

/** What the correction brief says of a change the tree holds. */
export const heldRemark = "This tree holds this change. Keep it."

/**
 * What the correction brief says of a change the tree does not hold: only
 * what is known (finding F2 of review mxdjoba3-z7tiuj).
 */
export const notHeldRemark = String.ReducerConcat.combineAll([
  "This change is on no chain of logged changes from the reviewed tree\n",
  "to this tree.",
])

/** What the review brief says of a change the tree under review holds. */
export const reviewHeldRemark = "This tree holds this change."

/**
 * What the review brief says of a change only the reviewed edit's start
 * holds.
 */
export const startHeldRemark = String.ReducerConcat.combineAll([
  "The tree the agent's last step started from holds this change; this\n",
  "tree is on no chain of logged changes through it.",
])

/** What the review brief says of a change neither tree holds. */
export const reviewNotHeldRemark = String.ReducerConcat.combineAll([
  "This change is on no chain of logged changes to this tree or to the\n",
  "tree the agent's last step started from.",
])
