// The briefs' section "Changes logged earlier in this session" (dogfood-37
// ruling 4): every change of the session logged before the brief's window,
// in log order, each with its header line as the changes section gives it,
// its paths, each saying whether this tree has there what the change wrote,
// and the pointer to its patch. The patch is never inline and never a slot
// of the byte budget, so the section counts as text (ruling 6). Program
// compares the trees and passes the result; nothing here reads a file.
import { Array as Arr, Option, String } from "effect"
import type { ComparedPath, EarlierChange } from "../domain/earlier-changes.ts"
import { headerLine } from "./brief-changes.ts"
import { lineBreak, paragraphBreak, quoted, section } from "./brief-layout.ts"
import { pointerLine } from "./brief-patch.ts"

/** The section's heading. */
const earlierHeading = "Changes logged earlier in this session"

/**
 * The introduction, after the words saying when the edits were made: they
 * are not the agent's work, and the path lines compare only those paths.
 */
const introductionAfter = (when: string) =>
  String.ReducerConcat.combineAll([
    `The owner or the coordinator made these edits ${when}\n`,
    "and logged them with `tl change`, in this order. They are not the\n",
    "agent's work. For each path a change wrote, the line says whether this\n",
    "tree has at that path what the change wrote there; nothing else is\n",
    "compared.",
  ])

/** The review brief's introduction. */
const reviewIntroduction = introductionAfter("before the last review")

/** The correction brief's introduction. */
const correctionIntroduction = introductionAfter("before the review")

/** The line before a change's paths. */
const pathsLead = "Paths:"

/** What a path line says when the tree has what the change wrote. */
const hasIt = "this tree has what the change wrote"

/** What a path line says when the tree differs there. */
const differsFromIt = "this tree differs from what the change wrote"

/**
 * The review brief's section on `earlier`, the changes logged before the
 * last review; none when there is none.
 */
export const reviewEarlierSection = (
  earlier: ReadonlyArray<EarlierChange> | undefined,
): ReadonlyArray<string> => earlierSection(reviewIntroduction, earlier)

/**
 * The correction brief's section on `earlier`, the changes logged before
 * the review it answers; none when there is none.
 */
export const correctionEarlierSection = (
  earlier: ReadonlyArray<EarlierChange> | undefined,
): ReadonlyArray<string> => earlierSection(correctionIntroduction, earlier)

/**
 * The section with `introduction`, each change as {@link earlierText}
 * shows it, separated as the changes section separates its changes; none
 * with no change, as when none was given.
 */
const earlierSection = (
  introduction: string,
  earlier: ReadonlyArray<EarlierChange> | undefined,
): ReadonlyArray<string> => {
  const changes = Option.getOrElse(Option.fromNullishOr(earlier), () =>
    Arr.empty(),
  )
  return Arr.isReadonlyArrayEmpty(changes)
    ? Arr.empty()
    : [
        section(
          earlierHeading,
          Arr.join(
            Arr.prepend(Arr.map(changes, earlierText), introduction),
            paragraphBreak,
          ),
        ),
      ]
}

/** One change: its header line, its compared paths and its pointer. */
const earlierText = (earlier: EarlierChange): string =>
  Arr.join(
    [
      headerLine(earlier.change),
      Arr.join(
        Arr.prepend(Arr.map(earlier.paths, pathLine), pathsLead),
        lineBreak,
      ),
      pointerLine(earlier.change),
    ],
    paragraphBreak,
  )

/** One path: its status, the path quoted, and what this tree has there. */
const pathLine = (compared: ComparedPath): string =>
  String.ReducerConcat.combineAll([
    `- ${compared.changed.status} ${quoted(compared.changed.path)}: `,
    compared.treeHasIt ? hasIt : differsFromIt,
  ])
