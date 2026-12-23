// The tail of a check's output the review brief shows (dogfood-27 ruling
// 5), chosen from the archived bytes, never from decoded text: at most the
// last `tailMaxLines` lines and the last `tailMaxBytes` bytes, the start
// cut on a UTF-8 character boundary. Apart from brief-checks.ts, which
// renders it, so each stays short.
import { Array as Arr, Option, String as Str } from "effect"

/**
 * The tail of an output: its bytes, a copy of their own that holds no
 * buffer of the whole output (correction finding F3), and whether earlier
 * bytes were cut.
 */
export interface OutputTail {
  readonly bytes: Uint8Array
  readonly cut: boolean
}

/**
 * The most lines of an output's tail (dogfood-27 ruling 5): a final
 * newline ends the last line and adds none.
 */
export const tailMaxLines = 120

/** The most bytes of an output's tail, before decoding (ruling 5). */
export const tailMaxBytes = 8_192

/** The newline byte. */
const newlineByte = 0x0a

/** The most continuation bytes that follow a lead byte in UTF-8. */
const maxContinuations = 3

/** The most bytes of one well-formed UTF-8 sequence. */
const maxSequenceBytes = 4

/**
 * Exactly one well-formed UTF-8 sequence of more than one byte, in a text
 * whose each character stands for one byte: the published pattern of the
 * Unicode Standard's Table 3-7 (also W3C's "Multilingual form encoding"),
 * copied, not derived. Its narrowed second bytes exclude overlong forms,
 * surrogates and code points past U+10FFFF.
 */
const wellFormedSequence = new RegExp(
  Arr.join(
    [
      "^(?:[\\xC2-\\xDF][\\x80-\\xBF]",
      "\\xE0[\\xA0-\\xBF][\\x80-\\xBF]",
      "[\\xE1-\\xEC\\xEE\\xEF][\\x80-\\xBF]{2}",
      "\\xED[\\x80-\\x9F][\\x80-\\xBF]",
      "\\xF0[\\x90-\\xBF][\\x80-\\xBF]{2}",
      "[\\xF1-\\xF3][\\x80-\\xBF]{3}",
      "\\xF4[\\x80-\\x8F][\\x80-\\xBF]{2})$",
    ],
    "|",
  ),
  "u",
)

/**
 * The tail of `bytes` (dogfood-27 ruling 5): from the later of the start
 * of the last {@link tailMaxLines} lines and the start of the last
 * {@link tailMaxBytes} bytes, moved past the rest of a well-formed UTF-8
 * sequence that the byte cut splits, so the cut falls on a character
 * boundary; a byte there that ends no well-formed sequence stays and is
 * decoded as U+FFFD (correction finding F2). A final newline ends the last
 * line and adds none. The tail's bytes are copied, so keeping the tail
 * keeps no more than {@link tailMaxBytes} bytes alive.
 */
export const outputTail = (bytes: Uint8Array): OutputTail => {
  const floor = Math.max(0, bytes.byteLength - tailMaxBytes)
  const start = Math.max(lineStart(bytes, floor), boundaryFrom(bytes, floor))
  return { bytes: Uint8Array.from(bytes.subarray(start)), cut: start > 0 }
}

/**
 * Where the last {@link tailMaxLines} lines start, judged from `floor` on;
 * 0 when fewer lines than that end at or after `floor`, where the byte
 * bound decides. The final newline is not counted.
 */
const lineStart = (bytes: Uint8Array, floor: number): number => {
  const ends = newlinesFrom(bytes, floor)
  return Option.getOrElse(
    Option.map(Arr.get(ends, Arr.length(ends) - tailMaxLines), nextIndex),
    () => 0,
  )
}

/**
 * The positions of the newlines at or after `floor`, but for a final one,
 * which ends the last line and starts none.
 */
const newlinesFrom = (
  bytes: Uint8Array,
  floor: number,
): ReadonlyArray<number> =>
  Arr.flatMap(Arr.fromIterable(bytes.subarray(floor)), (byte, offset) =>
    byte === newlineByte && floor + offset < bytes.byteLength - 1
      ? [floor + offset]
      : Arr.empty(),
  )

/**
 * `floor` moved to the end of the well-formed sequence that starts before
 * it and ends after it, if one does; otherwise `floor` itself, so a stray
 * continuation byte there stays. Only one lead byte can cover `floor`,
 * since a sequence's later bytes are never lead bytes.
 */
const boundaryFrom = (bytes: Uint8Array, floor: number): number =>
  Option.getOrElse(
    Arr.findFirst(
      Arr.flatMap(Arr.range(1, maxContinuations), (back) =>
        Arr.map(Arr.range(back + 1, maxSequenceBytes), (length) => ({
          start: floor - back,
          end: floor - back + length,
        })),
      ),
      (span) => wellFormedAt(bytes, span.start, span.end),
    ),
    () => ({ end: floor }),
  ).end

/**
 * Whether the bytes from `at` up to `end` are inside `bytes` and are one
 * well-formed sequence ({@link wellFormedSequence}).
 */
const wellFormedAt = (bytes: Uint8Array, at: number, end: number): boolean =>
  at >= 0 &&
  end <= bytes.byteLength &&
  wellFormedSequence.test(byteText(bytes.subarray(at, end)))

/** `bytes` as text, one character per byte, for {@link wellFormedSequence}. */
const byteText = (bytes: Uint8Array): string =>
  Str.ReducerConcat.combineAll(Arr.map(Arr.fromIterable(bytes), byteCharacter))

/** The character that stands for `byte`: the code point of its value. */
const byteCharacter = (byte: number): string => String.fromCharCode(byte)

/** The position after `index`. */
const nextIndex = (index: number): number => index + 1
