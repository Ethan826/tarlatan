// The words of an incomplete review's notice (dogfood-32 ruling 4; the
// owner's ruling on F3 of the task review): the reviewer's reason, its
// first 300 characters with unsafe characters escaped, and how the owner
// completes the review. A session review is completed by backing up to
// the step before it (which restores the state before the review and
// refunds the round unless `--keep-count`), running and recording the
// checks the reviewer could not, then reviewing again; a task review by
// running the checks and rerunning it with a file of their results
// included. No admission rule changes. Before the recovery, the line
// names the file that keeps the findings the stopped review reported, or
// says it left none (owner ruling R3 of dogfood-33). Since dogfood-34
// (ruling 9) a session review that kept findings names two recoveries: a
// correction from the kept file, then the back-up. The launch prints
// the line after its result (after-result.ts); `status` shows the reason,
// the file and the recovery.
import { Array as Arr, Option, String } from "effect"
import type { OpId } from "../domain/ids.ts"
import { reversiblyPrintable } from "../domain/printable.ts"
import type { BackUpTarget } from "../domain/session-commands.ts"
import { backUpCommand } from "./back-up-command.ts"
import { oneLineShellWord } from "./shell-word.ts"

/** The most characters of the reviewer's reason a notice shows. */
const shownReasonCharacters = 300

/**
 * The reviewer's reason as a notice shows it: its first 300 characters,
 * counted in code points, so a character outside the Basic Multilingual
 * Plane is never split, then written with Domain's `reversiblyPrintable`
 * (F1 of review mxg9f0ct-jywtmg): every character that could move the
 * cursor, start a line or reorder the text (a vertical tab, an escape
 * sequence's escape) is written as its `\u{..}` escape and a backslash
 * doubled, so the reason can neither break nor erase the line. The launch
 * notice and `status` both show it through here.
 */
export const shownIncompleteReason = (reason: string): string =>
  reversiblyPrintable(
    String.ReducerConcat.combineAll(
      Arr.take(Arr.fromIterable(reason), shownReasonCharacters),
    ),
  )

/**
 * How the owner completes a session review that stopped: `tl back-up` to
 * `target`, the step before the review, then the checks recorded with
 * `tl check` or waived, then `tl review --waive --attest`.
 */
export const sessionReviewRecovery = (target: BackUpTarget): string =>
  String.ReducerConcat.combineAll([
    `tl ${backUpCommand(target)}, which restores the state before the `,
    "review and refunds the round unless --keep-count is given; then run ",
    "the checks the reviewer could not and record them with tl check, or ",
    "tl check waive --note <reason>; then tl review --waive --attest.",
  ])

/**
 * The recovery of a session review that stopped (dogfood-34 ruling 9): with
 * `findingsFile`, the file that keeps the findings it reported, first a
 * correction from that file, `tl correct --findings <file> --waive
 * --attest` after the owner edits it, the path one shell word on one line
 * (`oneLineShellWord`), then the back-up of {@link sessionReviewRecovery};
 * with none, that back-up alone, as before.
 */
export const sessionReviewRecoveryFrom = (
  target: BackUpTarget,
  findingsFile: Option.Option<string>,
): string =>
  Option.match(findingsFile, {
    onNone: () => sessionReviewRecovery(target),
    onSome: (path) =>
      String.ReducerConcat.combineAll([
        "edit the kept findings to those to correct, then ",
        `tl correct --findings ${oneLineShellWord(path)} --waive --attest; `,
        `or ${sessionReviewRecovery(target)}`,
      ]),
  })

/**
 * How the owner completes a task review of `taskPath` that stopped: the
 * checks run, their results in a file, and the review run again with
 * that file included. The path is one shell word on one line
 * (`oneLineShellWord`; F1 of review mxg5wfhv-semdxg), so a path with a
 * space or a line feed reaches the rerun as one argument.
 */
export const taskReviewRecovery = (taskPath: string): string =>
  String.ReducerConcat.combineAll([
    "run the checks the reviewer could not, write their results to a file, ",
    `and run tl task review ${oneLineShellWord(taskPath)} --include <file>.`,
  ])

/**
 * The line a session review `opId` that stopped for `reason` prints after
 * its result, naming `findingsFile`, the file that keeps its findings
 * (none when it wrote none), with the recovery through `target` and that
 * file ({@link sessionReviewRecoveryFrom}).
 */
export const sessionReviewIncompleteLine = (
  opId: OpId,
  reason: string,
  target: BackUpTarget,
  findingsFile: Option.Option<string>,
): string =>
  noticeLine(`review ${opId}`, reason, {
    findingsFile,
    recovery: sessionReviewRecoveryFrom(target, findingsFile),
  })

/**
 * The line a task review `opId` of `taskPath` that stopped for `reason`
 * prints after its result, naming `findingsFile` as the session review's
 * line does.
 */
export const taskReviewIncompleteLine = (
  opId: OpId,
  reason: string,
  taskPath: string,
  findingsFile: Option.Option<string>,
): string =>
  noticeLine(`task review ${opId}`, reason, {
    findingsFile,
    recovery: taskReviewRecovery(taskPath),
  })

/**
 * The sentence naming the file that keeps a stopped review's findings,
 * its path one shell word on one line (`oneLineShellWord`), or saying the
 * review left none (owner ruling R3).
 */
export const incompleteFindingsSentence = (
  findingsFile: Option.Option<string>,
): string =>
  Option.match(findingsFile, {
    onNone: () => "The review left no findings.",
    onSome: (path) =>
      `The findings it reported are kept in ${oneLineShellWord(path)}.`,
  })

/** What a notice says after the reason: the findings file and recovery. */
interface NoticeTail {
  readonly findingsFile: Option.Option<string>
  readonly recovery: string
}

/** The notice for `review`, its shown reason, its file and its recovery. */
const noticeLine = (review: string, reason: string, tail: NoticeTail) =>
  String.ReducerConcat.combineAll([
    `The reviewer marked ${review} incomplete: `,
    `${shownIncompleteReason(reason)}. `,
    `${incompleteFindingsSentence(tail.findingsFile)} `,
    `To complete the review: ${tail.recovery}`,
  ])
