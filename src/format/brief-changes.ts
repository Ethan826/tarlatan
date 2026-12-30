// The briefs' sections on logged changes (shared session record design,
// section 6; dogfood-25 owner rulings 5 and 14): the review brief's
// "Logged changes since the last review" and the correction brief's
// "Changes logged since the review". Each change in log order shows who
// logged it, the note, its paths with their status, and its patch, inline
// or as a pointer, as brief-patch.ts shows it. The correction brief also
// says, per change, whether the tree it corrects holds it, and asks the
// corrector to keep those (finding F3 of review mxdipt2p-ex8mkr).
// The review brief says whether the tree under review holds it, else
// whether the agent's last step started from a tree that does (finding F1
// of review mxdjoba3-z7tiuj). Of a change no tree holds, each says only
// that it is on no chain of logged changes to that tree (finding F2).
// Program reads each patch file and passes its bytes, with the strict
// UTF-8 decoder Runtime owns; nothing here reads a file. The introductions
// and what a section says of each change are in brief-changes-words.ts.
import { Array as Arr, Option } from "effect"
import type { ChangeRecorded } from "../domain/change-events.ts"
import type { OpId, Revision } from "../domain/ids.ts"
import {
  correctionIntroduction,
  heldRemark,
  notHeldRemark,
  reviewHeldRemark,
  reviewIntroduction,
  reviewNotHeldRemark,
  startHeldRemark,
} from "./brief-changes-words.ts"
import { type Role, Roles } from "../domain/roles.ts"
import type { FindingSettled } from "../domain/settlement-events.ts"
import { lineBreak, paragraphBreak, quoted, section } from "./brief-layout.ts"
import { patchParagraph } from "./brief-patch.ts"
import { listedSettlements, settlementParagraphs } from "./brief-settlements.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/** One logged change and the bytes of its published patch. */
export interface LoggedChange {
  readonly change: ChangeRecorded
  readonly patch: Uint8Array
}

/**
 * A brief's changes in log order, decoder, `pointers` and `slots`, and
 * since dogfood-56 the settlements the brief lists under their changes,
 * in this section and in the earlier one (ruling 14).
 */
export interface LoggedChanges {
  readonly changes: ReadonlyArray<LoggedChange>
  readonly utf8: StrictUtf8
  readonly pointers?: ReadonlyArray<OpId>
  readonly slots?: ReadonlyArray<OpId>
  readonly settlements?: ReadonlyArray<FindingSettled>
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
  changes: Arr.empty(),
  utf8: () => Option.none(),
  inTree: Arr.empty(),
  inStart: Arr.empty(),
}

/** The heading of the review brief's section. */
const reviewHeading = "Logged changes since the last review"

/** The heading of the correction brief's section. */
const correctionHeading = "Changes logged since the review"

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
  changesSection(
    reviewHeading,
    reviewIntroduction,
    logged,
    (change) =>
      Arr.contains(logged.inTree, change.opId)
        ? reviewHeldRemark
        : Arr.contains(logged.inStart, change.opId)
          ? startHeldRemark
          : reviewNotHeldRemark,
    Roles.Reviewer,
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
    onNone: () => Arr.empty(),
    onSome: (given) =>
      changesSection(
        correctionHeading,
        correctionIntroduction(tree),
        given,
        (change) =>
          Arr.contains(given.inTree, change.opId) ? heldRemark : notHeldRemark,
        Roles.Corrector,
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
 * `remark` says of it and the settlements listed for `reader`; none with
 * no change.
 */
const changesSection = (
  heading: string,
  introduction: string,
  logged: LoggedChanges,
  remark: ChangeRemark,
  reader: Role,
): ReadonlyArray<string> =>
  Arr.isReadonlyArrayEmpty(logged.changes)
    ? Arr.empty()
    : [
        section(
          heading,
          Arr.join(
            Arr.prepend(
              Arr.map(logged.changes, changeText(logged, remark, reader)),
              introduction,
            ),
            paragraphBreak,
          ),
        ),
      ]

/**
 * One change: its operation, who logged it and its note, what `remark`
 * says of it, the findings it settles that the brief lists (dogfood-56
 * ruling 14), its paths, then its patch inline, a pointer to it (always
 * when `given.pointers` names it), or nothing for an empty patch.
 */
const changeText =
  (given: LoggedChanges, remark: ChangeRemark, reader: Role) =>
  (logged: LoggedChange): string =>
    Arr.join(
      [
        headerLine(logged.change),
        remark(logged.change),
        ...settlementParagraphs(
          logged.change.opId,
          listedSettlements(given),
          reader,
        ),
        pathLines(logged.change),
        ...patchParagraph(
          logged.change,
          logged.patch,
          given.utf8,
          given.pointers,
          given.slots,
        ),
      ],
      paragraphBreak,
    )

/** The change's operation, who logged it and its note (brief-earlier.ts). */
export const headerLine = (change: ChangeRecorded): string =>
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
