// The lines of a published raw file as the cost decoders read them
// (dogfood-20 owner ruling 3): the file's bytes split on `\n`, a final line
// without one counting as a line, each line decoded on its own as strict
// UTF-8 and then as JSON. A line that is not UTF-8, even one that would be a
// valid event once its bad bytes were replaced, or not JSON, gives no value;
// it is still a line, so it can follow a result. Empty lines are dropped,
// since a stream normally ends with a newline (finding F3). The strict
// decoder is injected: Format imports nothing outside effect, and Runtime
// owns the platform's decoder.
//
// Blind spot (the coordinator's ruling R4 on review finding F2): the cost
// decoders judge each number as `JSON.parse` reads it, an IEEE double, and
// there is no custom number parser. A literal that differs from a valid
// value only beyond double precision is outside the input domain and is not
// detected: `9007199254740990.5` reads as the safe integer
// `9007199254740990`, and `-1e-400` reads as negative zero. Negative zero,
// however it is spelled, is recorded as 0 ({@link positiveZero}).
import { Array as Arr, Iterable, Option, Result, Schema } from "effect"

/** The text of `bytes` when they are valid UTF-8, and none otherwise. */
export type StrictUtf8 = (bytes: Uint8Array) => Option.Option<string>

/**
 * One non-empty line of a raw file: its JSON value, or none when the line is
 * not UTF-8 or not JSON.
 */
export type CostLine = Option.Option<unknown>

/** The byte of `\n`, which ends a line. */
const newlineByte = 0x0a

const decodeJson = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Unknown),
)

/**
 * The non-empty lines of `bytes`, in order, each decoded with `utf8` and
 * then as JSON; see {@link CostLine}. The whole file is held in memory, as
 * publication already holds it (finding F2).
 */
export const costLines =
  (utf8: StrictUtf8) =>
  (bytes: Uint8Array): ReadonlyArray<CostLine> =>
    Arr.map(Arr.filter(byteLines(bytes), isNonEmpty), decodedLine(utf8))

/**
 * `value`, with negative zero read as 0. `JSON.parse` gives negative zero for
 * `-0`, `-0.0` and a negative literal smaller than the least double, such as
 * `-1e-400`; it passes the at-least-0 checks of a token count and a dollar
 * amount, so the decoders record it as 0 (the coordinator's ruling R4 on
 * review finding F2). Every other value is returned unchanged.
 */
export const positiveZero = (value: number): number => (value === 0 ? 0 : value)

/** One line's bytes decoded as strict UTF-8, then as JSON. */
const decodedLine =
  (utf8: StrictUtf8) =>
  (line: Uint8Array): CostLine =>
    Option.flatMap(utf8(line), decodeJson)

/**
 * `bytes` split at each `\n`, without the line ends; the part after the last
 * `\n` is the last line, empty when the bytes end with one.
 */
const byteLines = (bytes: Uint8Array): ReadonlyArray<Uint8Array> => {
  const ends = lineEnds(bytes)
  const starts = Arr.prepend(Arr.map(ends, afterEnd), 0)
  const limits = Arr.append(ends, bytes.byteLength)
  return Arr.zipWith(starts, limits, lineBetween(bytes))
}

/** The bytes of `bytes` from `start` up to, not including, `limit`. */
const lineBetween =
  (bytes: Uint8Array) =>
  (start: number, limit: number): Uint8Array =>
    bytes.subarray(start, limit)

/**
 * The indexes of the `\n` bytes of `bytes`, in order. The bytes are read
 * lazily through their iterator, so only the line ends are collected and no
 * array of every byte is made beside the file (finding F2 of review
 * mxare61f-5ot2eo).
 */
const lineEnds = (bytes: Uint8Array): ReadonlyArray<number> =>
  Arr.fromIterable(Iterable.filterMap(bytes, newlineAt))

/** The index of a `\n` byte, and nothing for any other byte. */
const newlineAt = (byte: number, index: number) =>
  byte === newlineByte ? Result.succeed(index) : Result.failVoid

/** The index after a line end, where the next line starts. */
const afterEnd = (end: number): number => end + 1

/** Whether a line holds at least one byte. */
const isNonEmpty = (line: Uint8Array): boolean => line.byteLength > 0
