// The byte budget of the review and correction briefs (finding F1 of
// review mxdl9zjt-ac9eg2). Each brief is one argument of the client's argv,
// so it may hold at most `maxBriefBytes` bytes of UTF-8, the limit the
// task review keeps. Each patch shown inline is capped on its own
// (brief-patch.ts), so several near that cap could still take the brief
// past the limit and fail the launch after batch I. `fittedBrief` renders
// the brief with every eligible patch inline, then with the largest shown
// as a pointer, then the two largest, and so on, until it fits; Program
// refuses the command before batch I when it fits with none inline.
import { Array as Arr, Option, Order, Result } from "effect"
import type { OpId } from "../domain/ids.ts"
import { maxBriefBytes } from "../domain/task-review.ts"
import type { LoggedChange, LoggedChanges } from "./brief-changes.ts"
import { showsInline } from "./brief-patch.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/** A patch that would be shown inline: its change, size and log position. */
interface Candidate {
  readonly opId: OpId
  readonly bytes: number
  readonly index: number
}

/**
 * The size of `text` in bytes of UTF-8, as the argv carries it: one byte
 * per code point below U+0080, two below U+0800, three below U+10000 (a
 * lone surrogate included, which an encoder writes as U+FFFD), four above.
 */
export const briefBytes = (text: string): number =>
  Arr.reduce(Arr.map(Arr.fromIterable(text), utf8Length), 0, plus)

/** The sum of two counts. */
const plus = (total: number, more: number): number => total + more

/** The bytes UTF-8 writes a code point from U+0080 to U+07FF in. */
const twoBytes = 2

/** The bytes UTF-8 writes a code point from U+0800 to U+FFFF in. */
const threeBytes = 3

/** The bytes UTF-8 writes a code point past U+FFFF in. */
const widestUtf8 = 4

/** The first code point UTF-8 writes in two bytes. */
const firstOfTwo = 0x80

/** The first code point UTF-8 writes in three bytes. */
const firstOfThree = 0x8_00

/** The first code point UTF-8 writes in four bytes. */
const firstOfFour = 0x1_00_00

/**
 * The UTF-8 widths by code point: each code point below `below` and at or
 * above the previous row's bound takes `bytes` bytes.
 */
const utf8Widths = [
  { below: firstOfTwo, bytes: 1 },
  { below: firstOfThree, bytes: twoBytes },
  { below: firstOfFour, bytes: threeBytes },
]

/** How many bytes of UTF-8 the one code point in `character` takes. */
const utf8Length = (character: string): number => {
  const point = Option.getOrElse(
    Option.fromNullishOr(character.codePointAt(0)),
    () => 0,
  )
  return Option.match(
    Arr.findFirst(utf8Widths, (width) => point < width.below),
    { onNone: () => widestUtf8, onSome: (width) => width.bytes },
  )
}

/**
 * Largest first; among equal sizes, the later change in the log first, so
 * the budget points the patch that saves the most, and of two alike the
 * one logged last.
 */
const largestFirst: Order.Order<Candidate> = Order.combine(
  Order.flip(Order.mapInput(Order.Number, (it: Candidate) => it.bytes)),
  Order.flip(Order.mapInput(Order.Number, (it: Candidate) => it.index)),
)

/**
 * The operations of the patches `logged` would show inline, in the order
 * the budget turns them into pointers ({@link largestFirst}). A patch
 * already shown as a pointer or not at all saves nothing, so it is not
 * among them.
 */
const pointerOrder = (logged: LoggedChanges): ReadonlyArray<OpId> => {
  const candidates = Arr.flatMap(logged.changes, candidate(logged.utf8))
  return Arr.map(Arr.sort(candidates, largestFirst), (it) => it.opId)
}

/**
 * Change `shown`, at log position `index`, as a candidate for a pointer
 * when its patch would be shown inline under `utf8`; none otherwise.
 */
const candidate =
  (utf8: StrictUtf8) =>
  (shown: LoggedChange, index: number): ReadonlyArray<Candidate> =>
    showsInline(shown.patch, utf8)
      ? [{ opId: shown.change.opId, bytes: shown.patch.byteLength, index }]
      : []

/**
 * The brief `render` makes of `logged` within {@link maxBriefBytes}: with
 * every eligible patch inline when that fits, else with the fewest patches
 * shown as pointers, chosen largest first (among equal sizes, the change
 * logged later first), that make it fit.
 * Fails with the brief's size in bytes when it does not fit even with every
 * patch a pointer, for the caller to refuse before anything is written.
 */
export const fittedBrief = <A extends LoggedChanges>(
  logged: A,
  render: (logged: A) => string,
): Result.Result<string, number> => {
  const order = pointerOrder(logged)
  const rendered = (count: number) =>
    render({ ...logged, pointers: Arr.take(order, count) })
  return Option.match(
    Arr.findFirst(Arr.range(0, Arr.length(order)), (count) =>
      Option.filter(Option.some(rendered(count)), fits),
    ),
    {
      onSome: (brief) => Result.succeed(brief),
      onNone: () => Result.fail(briefBytes(rendered(Arr.length(order)))),
    },
  )
}

/** Whether a brief fits in one argument. */
const fits = (brief: string): boolean => briefBytes(brief) <= maxBriefBytes
