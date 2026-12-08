// The byte budget of the review and correction briefs (finding F1 of
// review mxdl9zjt-ac9eg2). Each brief is one argument of the client's argv,
// so it may hold at most `maxBriefBytes` bytes of UTF-8, the limit the
// task review keeps. Each patch shown inline is capped on its own
// (brief-patch.ts), so several near that cap could still take the brief
// past the limit and fail the launch after batch I. `fittedBrief` turns
// the largest patches into pointers, as few as make the brief fit,
// rendering it once, measuring each patch's block and pointer once and
// filling the placeholders in one pass (dogfood-26 ruling 9); Program
// refuses the command before batch I when the brief does not fit even
// with every patch a pointer. An empty patch is shown as nothing, so it is
// never a candidate and adds no bytes to the estimate.
import { Array as Arr, Option, Order, Record, Result } from "effect"
import type { OpId } from "../domain/ids.ts"
import { maxBriefBytes } from "../domain/task-review.ts"
import type { LoggedChange, LoggedChanges } from "./brief-changes.ts"
import {
  filledSlots,
  inlineBlock,
  patchSlot,
  pointerLine,
} from "./brief-patch.ts"
import type { StrictUtf8 } from "./cost-lines.ts"

/**
 * A patch that would be shown inline: its change, size and log position,
 * its inline block and its pointer, and the bytes each takes in a brief.
 */
interface Candidate {
  readonly opId: OpId
  readonly bytes: number
  readonly index: number
  readonly inline: string
  readonly pointer: string
  readonly inlineBytes: number
  readonly pointerBytes: number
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

// The order below is built as the module loads from these two functions,
// so they stay above it.
/** A candidate's patch size in bytes. */
const patchSizeOf = (candidate: Candidate): number => candidate.bytes

/** A candidate's position in the log. */
const logIndexOf = (candidate: Candidate): number => candidate.index

/**
 * Largest first; among equal sizes, the later change in the log first, so
 * the budget points the patch that saves the most, and of two alike the
 * one logged last.
 */
const largestFirst: Order.Order<Candidate> = Order.combine(
  Order.flip(Order.mapInput(Order.Number, patchSizeOf)),
  Order.flip(Order.mapInput(Order.Number, logIndexOf)),
)

/**
 * The brief `render` makes of `logged` within {@link maxBriefBytes}: with
 * every eligible patch inline when that fits, else with the fewest patches
 * shown as pointers, chosen largest first (among equal sizes, the change
 * logged later first), that make it fit. It renders once, with a
 * placeholder for each eligible patch (`patchSlot`), measures each
 * patch's inline block and pointer once, adds the sizes up in that order
 * to find how many pointers fit, and puts each block or pointer in its
 * placeholder (dogfood-26 ruling 9). Fails with the brief's size in bytes
 * when it does not fit even with every patch a pointer, for the caller to
 * refuse before anything is written.
 */
export const fittedBrief = <A extends LoggedChanges>(
  logged: A,
  render: (logged: A) => string,
): Result.Result<string, number> => {
  const candidates = pointerOrder(logged)
  const slotted = render({ ...logged, slots: Arr.map(candidates, opIdOf) })
  const sizes = Arr.scan(
    candidates,
    briefBytes(slotted) + Arr.reduce(candidates, 0, slotSaving),
    withPointer,
  )
  return Option.match(Arr.findFirstIndex(sizes, fitsBudget), {
    onSome: (pointed) => Result.succeed(filled(slotted, candidates, pointed)),
    onNone: () => Result.fail(Arr.lastNonEmpty(sizes)),
  })
}

/**
 * The patches `logged` would show inline, each with its block and pointer
 * measured, in the order the budget turns them into pointers
 * ({@link largestFirst}). A patch already shown as a pointer or not at
 * all (an empty one, correction F7) saves nothing, so it is not among
 * them.
 */
const pointerOrder = (logged: LoggedChanges): ReadonlyArray<Candidate> =>
  Arr.sort(Arr.flatMap(logged.changes, candidate(logged.utf8)), largestFirst)

/**
 * Change `shown`, at log position `index`, as a candidate for a pointer
 * when its patch would be shown inline under `utf8`; none otherwise.
 */
const candidate =
  (utf8: StrictUtf8) =>
  (shown: LoggedChange, index: number): ReadonlyArray<Candidate> =>
    Option.match(inlineBlock(shown.patch, utf8), {
      onNone: () => [],
      onSome: (inline) => [measured(shown, index, inline)],
    })

/** A candidate with its inline block and pointer, each measured once. */
const measured = (
  shown: LoggedChange,
  index: number,
  inline: string,
): Candidate => {
  const pointer = pointerLine(shown.change)
  return {
    opId: shown.change.opId,
    bytes: shown.patch.byteLength,
    index,
    inline,
    pointer,
    inlineBytes: briefBytes(inline),
    pointerBytes: briefBytes(pointer),
  }
}

/**
 * The size so far, with the placeholder of `next` taken out and its inline
 * block put in.
 */
const slotSaving = (total: number, next: Candidate): number =>
  total - briefBytes(patchSlot(next.opId)) + next.inlineBytes

/** The size so far with `next` turned from its inline block to a pointer. */
const withPointer = (total: number, next: Candidate): number =>
  total - next.inlineBytes + next.pointerBytes

/**
 * The brief with the first `pointed` candidates' placeholders holding their
 * pointers and the rest their inline blocks, filled in one pass over the
 * brief (`filledSlots`; correction F8), not one pass per candidate.
 */
const filled = (
  slotted: string,
  candidates: ReadonlyArray<Candidate>,
  pointed: number,
): string =>
  filledSlots(
    slotted,
    Record.fromEntries(Arr.map(candidates, slotEntry(pointed))),
  )

/**
 * A candidate's operation and the text its placeholder holds: its pointer
 * when it is among the first `pointed`, else its inline block.
 */
const slotEntry =
  (pointed: number) =>
  (next: Candidate, index: number): readonly [string, string] => [
    next.opId,
    index < pointed ? next.pointer : next.inline,
  ]

/** Whether a brief of `bytes` bytes fits in one argument. */
const fitsBudget = (bytes: number): boolean => bytes <= maxBriefBytes

/** A candidate's operation. */
const opIdOf = (candidate: Candidate): OpId => candidate.opId
