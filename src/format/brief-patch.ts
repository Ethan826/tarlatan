// One logged change's patch as a brief shows it (dogfood-25 owner ruling
// 5; finding F1 of review mxdipt2p-ex8mkr): inline in a fenced block when
// its bytes are few enough, UTF-8 and few enough in lines, else a pointer
// to the patch file; nothing for an empty patch. A patch the brief's byte
// budget points to gets the pointer whatever its size (brief-budget.ts).
// Apart from brief-changes.ts so that module stays within its length.
import { Array as Arr, Option, String } from "effect"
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

/** The fewest backticks a fence holds, as Markdown requires. */
const shortestFence = 3

/** The character a Markdown fence is made of. */
const backtick = "`"

/** Before any character: no run of backticks. */
const noRun: BacktickRun = { current: 0, longest: 0 }

/** The line before a patch shown inline. */
const patchLead = "Patch:"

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
 * finding F1 of review mxdl9zjt-ac9eg2); none when absent. The byte limit
 * is judged first, so an oversized patch is never decoded.
 */
export const patchParagraph = (
  change: ChangeRecorded,
  patch: Uint8Array,
  utf8: StrictUtf8,
  pointers: ReadonlyArray<OpId> = [],
): ReadonlyArray<string> =>
  patch.byteLength === 0
    ? []
    : [
        Option.match(
          Arr.contains(pointers, change.opId)
            ? Option.none()
            : inlineText(patch, utf8),
          { onNone: () => pointerLine(change), onSome: inlinePatch },
        ),
      ]

/**
 * Whether `patch` would be shown inline, in a fenced block, rather than as
 * a pointer or as nothing: it is not empty, holds at most
 * {@link inlinePatchMaxBytes} bytes, is UTF-8 under `utf8` and holds at
 * most {@link inlinePatchMaxLines} lines.
 */
export const showsInline = (patch: Uint8Array, utf8: StrictUtf8): boolean =>
  patch.byteLength > 0 && Option.isSome(inlineText(patch, utf8))

/**
 * `patch`'s text when it is few enough in bytes, UTF-8 and few enough in
 * lines; none otherwise. The byte limit is judged first, so an oversized
 * patch is never decoded.
 */
const inlineText = (
  patch: Uint8Array,
  utf8: StrictUtf8,
): Option.Option<string> =>
  Option.filter(
    patch.byteLength <= inlinePatchMaxBytes ? utf8(patch) : Option.none(),
    fitsInLines,
  )

/** Whether a patch's text has few enough lines to show inline. */
const fitsInLines = (text: string): boolean =>
  patchLineCount(text) <= inlinePatchMaxLines

/** The pointer to a patch not shown (dogfood-25 owner ruling 5). */
const pointerLine = (change: ChangeRecorded): string =>
  `Patch in the session record: \`${change.patchFile}\``

/**
 * A patch inline in a fenced `diff` block whose fence is longer than any
 * run of backticks in the patch, so no line of it closes the block.
 */
const inlinePatch = (text: string): string => {
  const fence = String.repeat(fenceLength(text))(backtick)
  const body = String.endsWith(lineBreak)(text) ? text : `${text}${lineBreak}`
  return `${patchLead}${paragraphBreak}${fence}diff${lineBreak}${body}${fence}`
}

/** One more than the longest run of backticks in `text`, at least three. */
const fenceLength = (text: string): number =>
  Math.max(
    shortestFence,
    Arr.reduce(Arr.fromIterable(text), noRun, runAfter).longest + 1,
  )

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
