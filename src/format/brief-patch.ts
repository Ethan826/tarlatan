// One logged change's patch as a brief shows it (dogfood-25 owner ruling
// 5; finding F1 of review mxdipt2p-ex8mkr): inline in a fenced block when
// its bytes are few enough, UTF-8 and few enough in lines, else a pointer
// to the patch file; nothing for an empty patch. A patch the brief's byte
// budget points to gets the pointer whatever its size (brief-budget.ts).
// Apart from brief-changes.ts so that module stays within its length.
import { Array as Arr, Number, Option, Record, String } from "effect"
import type { ChangeRecorded } from "../domain/change-events.ts"
import type { OpId } from "../domain/ids.ts"
import { lineBreak, paragraphBreak } from "./brief-layout.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/**
 * The run of backticks a scan has reached: the one it is in and the
 * longest so far.
 */
interface BacktickRun {
  readonly current: number
  readonly longest: number
}

/**
 * The most lines a patch shown inline may hold (dogfood-25 owner ruling 5;
 * design section 6). A final newline ends the last line and adds none.
 */
export const inlinePatchMaxLines = 400

/**
 * The most bytes a patch shown inline may hold (finding F1 of review
 * mxdipt2p-ex8mkr): 32 KiB, about 400 lines of 80 columns. A patch of few
 * lines but more bytes, such as one long line, gets the pointer as an
 * oversized one does, so no one patch makes the brief large.
 */
export const inlinePatchMaxBytes = 32_768

/** The sizes in bytes a patch shown inline may have: not empty, capped. */
const inlineByteRange = { minimum: 1, maximum: inlinePatchMaxBytes }

/** The opening of a patch's placeholder, before its operation. */
const slotOpening = "\u0000tarlatan-patch-slot:"

/** The fewest backticks a fence holds, as Markdown requires. */
const shortestFence = 3

/** The character a Markdown fence is made of. */
const backtick = "`"

/** Before any character: no run of backticks. */
const noRun: BacktickRun = { current: 0, longest: 0 }

/** The line before a patch shown inline. */
const patchLead = "Patch:"

/** The NUL character. */
const nul = "\u0000"

/**
 * How many lines `text` holds: one per newline, and one more for text
 * after the last newline; none for empty text.
 */
export const patchLineCount = (text: string): number =>
  Arr.length(Arr.filter(Arr.fromIterable(text), isNewline)) +
  (String.isEmpty(text) || String.endsWith(lineBreak)(text) ? 0 : 1)

/**
 * The paragraph showing `change`'s `patch`: none when it is empty; inline
 * when it holds at most {@link inlinePatchMaxBytes} bytes, its bytes are
 * UTF-8 under `utf8` and it holds at most {@link inlinePatchMaxLines}
 * lines, and `pointers` does not name the change; else the pointer to its
 * file. The brief's byte budget chooses `pointers` (brief-budget.ts;
 * finding F1 of review mxdl9zjt-ac9eg2); none when absent. A change
 * `slots` names shows its {@link patchSlot} instead, which the budget
 * replaces once it has measured the brief. The byte limit is judged first,
 * so an oversized patch is never decoded.
 */
export const patchParagraph = (
  change: ChangeRecorded,
  patch: Uint8Array,
  utf8: StrictUtf8,
  pointers: ReadonlyArray<OpId> = Arr.empty(),
  slots: ReadonlyArray<OpId> = Arr.empty(),
): ReadonlyArray<string> =>
  patch.byteLength === 0
    ? Arr.empty()
    : Arr.contains(slots, change.opId)
      ? [patchSlot(change.opId)]
      : [shownPatch(change, patch, utf8, pointers)]

/**
 * Whether `patch` would be shown inline, in a fenced block, rather than as
 * a pointer or as nothing: it is not empty, holds at most
 * {@link inlinePatchMaxBytes} bytes, is UTF-8 under `utf8`, holds no NUL
 * and holds at most {@link inlinePatchMaxLines} lines.
 */
export const showsInline = (patch: Uint8Array, utf8: StrictUtf8): boolean =>
  Option.isSome(inlineText(patch, utf8))

/**
 * The fenced block `patch` is shown inline in, when it would be (see
 * {@link showsInline}); none otherwise, an empty patch included, since a
 * brief shows nothing for it (correction F7).
 */
export const inlineBlock = (
  patch: Uint8Array,
  utf8: StrictUtf8,
): Option.Option<string> => Option.map(inlineText(patch, utf8), inlinePatch)

/**
 * One more than the longest run of backticks in `text`, at least three: a
 * fence that no line of `text` can close. The check outputs' tails use it
 * too (brief-checks.ts).
 */
export const fenceLength = (text: string): number =>
  Math.max(
    shortestFence,
    Arr.reduce(Arr.fromIterable(text), noRun, runAfter).longest + 1,
  )

/** The pointer to a patch not shown (dogfood-25 owner ruling 5). */
export const pointerLine = (change: ChangeRecorded): string =>
  `Patch in the session record: \`${change.patchFile}\``

/**
 * The placeholder a brief holds for change `opId`'s patch while the byte
 * budget measures it (brief-budget.ts; dogfood-26 ruling 9): a NUL, a
 * fixed word and the operation, then a NUL. No brief that is launched
 * holds a NUL, so a placeholder never matches anything else.
 */
export const patchSlot = (opId: OpId): string => `${slotOpening}${opId}${nul}`

/**
 * `brief` with each {@link patchSlot} holding the text `texts` gives its
 * operation, in one pass over the brief (correction F8): the brief is
 * split once at every placeholder's opening, and each piece after the
 * first begins with its operation and the NUL that closes the
 * placeholder. A piece whose operation `texts` does not name keeps its
 * opening as it was. The pieces are joined, never replaced, so no `$` in a
 * text is read as a replacement pattern.
 */
export const filledSlots = (
  brief: string,
  texts: Record.ReadonlyRecord<string, string>,
): string => {
  const pieces = String.split(brief, slotOpening)
  return String.ReducerConcat.combineAll(
    Arr.appendAll(
      Arr.take(pieces, 1),
      Arr.map(Arr.drop(pieces, 1), slotPiece(texts)),
    ),
  )
}

/**
 * One piece after a placeholder's opening: the text of its operation, then
 * what follows the closing NUL; the piece with its opening put back when
 * it has no closing NUL or `texts` does not name its operation.
 */
const slotPiece =
  (texts: Record.ReadonlyRecord<string, string>) =>
  (piece: string): string =>
    Option.getOrElse(
      Option.flatMap(String.indexOf(nul)(piece), slotTextAt(texts, piece)),
      () => `${slotOpening}${piece}`,
    )

/** The piece's operation, ending at `closing`, replaced by its text. */
const slotTextAt =
  (texts: Record.ReadonlyRecord<string, string>, piece: string) =>
  (closing: number): Option.Option<string> =>
    Option.map(
      Record.get(texts, String.slice(0, closing)(piece)),
      followedBy(String.slice(closing + 1)(piece)),
    )

/** A slot's text with the brief's text after the slot behind it. */
const followedBy = (rest: string) => (text: string) => `${text}${rest}`

/** A non-empty patch inline, or its pointer when `pointers` names it. */
const shownPatch = (
  change: ChangeRecorded,
  patch: Uint8Array,
  utf8: StrictUtf8,
  pointers: ReadonlyArray<OpId>,
): string =>
  Option.getOrElse(
    Arr.contains(pointers, change.opId)
      ? Option.none()
      : inlineBlock(patch, utf8),
    () => pointerLine(change),
  )

/**
 * `patch`'s text when it is not empty, few enough in bytes, UTF-8, free of
 * NUL and few enough in lines; none otherwise. The byte limits are judged
 * first, so an empty or oversized patch is never decoded. A NUL is refused
 * because git judges a blob binary from its first 8,000 bytes only, so a
 * patch with a NUL past them is text to git, and a brief holding a NUL is
 * no valid argument (dogfood-26 ruling 9).
 */
const inlineText = (
  patch: Uint8Array,
  utf8: StrictUtf8,
): Option.Option<string> =>
  Option.filter(
    Number.between(patch.byteLength, inlineByteRange)
      ? utf8(patch)
      : Option.none(),
    fitsInline,
  )

/** Whether a patch's text has no NUL and few enough lines to show inline. */
const fitsInline = (text: string): boolean =>
  !String.includes(nul)(text) && patchLineCount(text) <= inlinePatchMaxLines

/**
 * A patch inline in a fenced `diff` block whose fence is longer than any
 * run of backticks in the patch, so no line of it closes the block.
 */
const inlinePatch = (text: string): string => {
  const fence = String.repeat(fenceLength(text))(backtick)
  const body = String.endsWith(lineBreak)(text) ? text : `${text}${lineBreak}`
  return `${patchLead}${paragraphBreak}${fence}diff${lineBreak}${body}${fence}`
}

/** The run of backticks after one more character. */
const runAfter = (run: BacktickRun, character: string): BacktickRun =>
  character === backtick
    ? {
        current: run.current + 1,
        longest: Math.max(run.longest, run.current + 1),
      }
    : { current: 0, longest: run.longest }

/** Whether a character is a newline. */
const isNewline = (character: string): boolean => character === lineBreak
