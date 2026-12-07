// The briefs' sections on logged changes (shared session record design,
// section 6; dogfood-25 owner rulings 5 and 14): the review brief's
// "Logged changes since the last review" and the correction brief's
// "Changes logged since the review". Each change in log order shows who
// logged it, the note, its paths with their status, and its patch, inline
// or as a pointer, as brief-patch.ts shows it. The correction brief also
// says, per change, whether the tree it corrects holds it, and
// asks the corrector to keep those (finding F3 of review mxdipt2p-ex8mkr).
// The review brief says whether the tree under review holds it, else
// whether the agent's last step started from a tree that does (finding F1
// of review mxdjoba3-z7tiuj). Of a change no tree holds, each says only
// that it is on no chain of logged changes to that tree (finding F2).
// Program reads each patch file and passes its bytes, with the strict
// UTF-8 decoder Runtime owns; nothing here reads a file.
import { Array as Arr, Option } from "effect"
import type { ChangeRecorded } from "../domain/change-events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import { lineBreak, paragraphBreak, quoted, section } from "./brief-layout.ts"
import { patchParagraph } from "./brief-patch.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/** One logged change and the bytes of its published patch. */
export interface LoggedChange {
  readonly change: ChangeRecorded
  readonly patch: Uint8Array
}

/**
 * The changes a brief shows, in log order, with the strict decoder their
 * patches are read with, and those whose patches the brief's byte budget
 * shows as pointers (`pointers`, brief-budget.ts; none when absent).
 */
export interface LoggedChanges {
  readonly changes: ReadonlyArray<LoggedChange>
  readonly utf8: StrictUtf8
  readonly pointers?: ReadonlyArray<OpId>
}

/**
 * The changes a correction brief shows, with the operations of those the
 * tree it corrects holds (`changesInTreeOf` in Features).
 */
export interface CorrectionChanges extends LoggedChanges {
  readonly inTree: ReadonlyArray<OpId>
}

/**
 * The changes a review brief shows, with the operations of those the tree
 * under review holds (`inTree`) and of those the tree the reviewed edit
 * started from holds (`inStart`), from `reviewChangesHeldOf` in Features.
 */
export interface ReviewChanges extends LoggedChanges {
  readonly inTree: ReadonlyArray<OpId>
  readonly inStart: ReadonlyArray<OpId>
}

/**
 * What a section says of one change after its header line and before its
 * paths: which tree holds it, or that none is known to.
 */
type ChangeRemark = (change: ChangeRecorded) => string

/** No change, read with no decoder, since there is no patch to read. */
const noChanges: ReviewChanges = {
  changes: [],
  utf8: () => Option.none(),
  inTree: [],
  inStart: [],
}

/** The heading of the review brief's section. */
const reviewHeading = "Logged changes since the last review"

/** The heading of the correction brief's section. */
const correctionHeading = "Changes logged since the review"

/**
 * What the review brief says before the changes: they are not the agent's
 * work, and each says which tree holds it (finding F1 of review
 * mxdjoba3-z7tiuj), with what holding means.
 */
const reviewIntroduction =
  "The owner or the coordinator made these edits between steps and logged\n" +
  "them with `tl change`, in this order. They are not the agent's work.\n" +
  "Each says which tree holds it: this tree, or the tree the agent's last\n" +
  "step started from. A tree holds a change when it is the tree the change\n" +
  "produced, or a chain of logged changes through the change reaches it."

/**
 * What the correction brief says before the changes: they are the
 * session's history since the review, each says whether `tree` holds it,
 * with what holding means, and the corrector keeps those it holds.
 */
const correctionIntroduction = (tree: Revision) =>
  "The owner or the coordinator made these edits after the review and\n" +
  "logged them with `tl change`, in this order. Each says whether tree\n" +
  `${tree} holds it: whether it is the tree the change produced, or a chain\n` +
  "of logged changes from the reviewed tree through the change reaches\n" +
  "it. Keep the changes it holds: do not undo them."

/** What the correction brief says of a change the tree holds. */
const heldRemark = "This tree holds this change. Keep it."

/**
 * What the correction brief says of a change the tree does not hold: only
 * what is known (finding F2 of review mxdjoba3-z7tiuj).
 */
const notHeldRemark =
  "This change is on no chain of logged changes from the reviewed tree\n" +
  "to this tree."

/** What the review brief says of a change the tree under review holds. */
const reviewHeldRemark = "This tree holds this change."

/**
 * What the review brief says of a change only the reviewed edit's start
 * holds.
 */
const startHeldRemark =
  "The tree the agent's last step started from holds this change; this\n" +
  "tree is on no chain of logged changes through it."

/** What the review brief says of a change neither tree holds. */
const reviewNotHeldRemark =
  "This change is on no chain of logged changes to this tree or to the\n" +
  "tree the agent's last step started from."

/** The line before a change's paths. */
const pathsLead = "Paths:"

/**
 * `logged` as given, or no change when none was given, as by a caller from
 * before dogfood-25.
 */
export const changesOf = (logged: ReviewChanges | undefined): ReviewChanges =>
  Option.getOrElse(Option.fromNullishOr(logged), () => noChanges)

/**
 * The review brief's section, or none when no change is given (since the
 * last review, or since the open for a first review): each change says
 * whether the tree under review holds it, else whether the reviewed edit's
 * start does, else that it is on no chain to either (finding F1 of review
 * mxdjoba3-z7tiuj).
 */
export const reviewChangesSection = (
  logged: ReviewChanges,
): ReadonlyArray<string> =>
  changesSection(reviewHeading, reviewIntroduction, logged, (change) =>
    Arr.contains(logged.inTree, change.opId)
      ? reviewHeldRemark
      : Arr.contains(logged.inStart, change.opId)
        ? startHeldRemark
        : reviewNotHeldRemark,
  )

/**
 * The correction brief's section for snapshot `tree`, or none when no
 * change is given: every change logged since the review, as history, each
 * saying whether `tree` holds it (finding F3 of review mxdipt2p-ex8mkr).
 */
export const correctionChangesSection = (
  tree: Revision,
  logged: CorrectionChanges | undefined,
): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(logged), {
    onNone: () => [],
    onSome: (given) =>
      changesSection(
        correctionHeading,
        correctionIntroduction(tree),
        given,
        (change) =>
          Arr.contains(given.inTree, change.opId) ? heldRemark : notHeldRemark,
      ),
  })

/**
 * Whether the tree holds every change given; true with none given. The
 * correction's opening says the tree holds the changes listed only then.
 */
export const allInTree = (logged: CorrectionChanges): boolean =>
  Arr.every(logged.changes, (shown) =>
    Arr.contains(logged.inTree, shown.change.opId),
  )

/**
 * A section with `heading` and `introduction`, each change with what
 * `remark` says of it; none with no change.
 */
const changesSection = (
  heading: string,
  introduction: string,
  logged: LoggedChanges,
  remark: ChangeRemark,
): ReadonlyArray<string> =>
  Arr.isReadonlyArrayEmpty(logged.changes)
    ? []
    : [
        section(
          heading,
          Arr.join(
            Arr.prepend(
              Arr.map(logged.changes, changeText(logged, remark)),
              introduction,
            ),
            paragraphBreak,
          ),
        ),
      ]

/**
 * One change: its operation, who logged it and its note, what `remark`
 * says of it, its paths, then its patch inline, a pointer to it (always
 * when `given.pointers` names it), or nothing for an empty patch.
 */
const changeText =
  (given: LoggedChanges, remark: ChangeRemark) =>
  (logged: LoggedChange): string =>
    Arr.join(
      [
        headerLine(logged.change),
        remark(logged.change),
        pathLines(logged.change),
        ...patchParagraph(
          logged.change,
          logged.patch,
          given.utf8,
          given.pointers,
        ),
      ],
      paragraphBreak,
    )

/** The change's operation, who logged it and its note. */
const headerLine = (change: ChangeRecorded): string =>
  `Change ${change.opId}, logged by ${change.by}: ${quoted(change.note)}`

/** The change's paths, one per line with its status. */
const pathLines = (change: ChangeRecorded): string =>
  Arr.join(
    Arr.prepend(
      Arr.map(
        change.paths,
        (changed) => `- ${changed.status} ${quoted(changed.path)}`,
      ),
      pathsLead,
    ),
    lineBreak,
  )
