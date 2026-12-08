// `tl check --follow` (dogfood-26 ruling 6): an entry's output passed to
// Program's `show` as it arrives, line by line, decoded leniently, while
// the entry runs. The output is read through the descriptor the check
// holds, from where the last read stopped, every poll; a line is shown once
// its newline has arrived, and the bytes after the last newline wait for
// the next read or the end. The published file keeps the exact bytes; only
// what is shown is decoded, so bytes that are not UTF-8 show as U+FFFD.
// Splitting at a newline byte never cuts a character, since UTF-8 never
// uses that byte inside one.
//
// Each poll's read and the showing of its lines run uninterruptibly
// (correction F3 of review mxe4ebka-qkut4m): a read moves the position past
// its whole batch before the lines are shown, so the entry's end, which
// stops the poll, waits for the batch in hand to be shown rather than cut
// it off and resume after it. Only the pause between polls is interrupted.
//
// Only `--follow` starts the follower (correction F3 of review
// mxene088-rc78xu): a plain check is given {@link noFollower}, so its
// output is not read, copied or decoded while the entry runs.
import {
  Array as Arr,
  Duration,
  Effect,
  Fiber,
  Option,
  Ref,
  Schedule,
  String,
} from "effect"
import type { CheckFiles } from "../runtime/check-files.ts"
import { lenientUtf8 } from "../runtime/child-output.ts"
import type { FollowEntry } from "./check-context.ts"

/** Where a follow stands: the next position to read, and a partial line. */
interface Followed {
  readonly position: number
  readonly pending: Uint8Array
}

/** How often a running entry's output is read, in milliseconds. */
const followPollMillis = 200

/** The newline byte. */
const newline = 0x0a

/**
 * Starts following the output open at `descriptor` and returns the effect
 * that finishes it: the poll stopped once its batch in hand is shown, the
 * rest read, every complete line shown, then the last partial line, if
 * any.
 */
export const followOutput = (
  files: CheckFiles,
  show: (line: string) => Effect.Effect<void>,
  descriptor: number,
) =>
  Effect.gen(function* () {
    const state = yield* Ref.make<Followed>({
      position: 0,
      pending: new Uint8Array(),
    })
    const step = followStep(files, show, descriptor, state)
    const poll = Effect.repeat(
      Effect.uninterruptible(step),
      Schedule.spaced(Duration.millis(followPollMillis)),
    )
    const fiber = yield* Effect.forkChild(poll)
    return Effect.gen(function* () {
      yield* Fiber.interrupt(fiber)
      yield* step
      yield* lastLine(state, show)
    })
  })

/** The follower of `tl check --follow`: {@link followOutput} over `files`. */
export const outputFollower =
  (
    files: CheckFiles,
    show: (line: string) => Effect.Effect<void>,
  ): FollowEntry =>
  (descriptor) =>
    followOutput(files, show, descriptor)

/**
 * The follower of a plain `tl check`: it starts nothing and its finish
 * does nothing, so the output is never read until it is published
 * (correction F3 of review mxene088-rc78xu).
 */
export const noFollower: FollowEntry = () => Effect.succeed(Effect.void)

/**
 * The follower for a check given `--follow` or not, as the production
 * builder chooses `show` by it: {@link outputFollower} over `files` and
 * `show`, or {@link noFollower}.
 */
export const followerOf = (
  follow: boolean,
  files: CheckFiles,
  show: (line: string) => Effect.Effect<void>,
): FollowEntry => (follow ? outputFollower(files, show) : noFollower)

/** One read of what arrived, its complete lines shown. */
const followStep = (
  files: CheckFiles,
  show: (line: string) => Effect.Effect<void>,
  descriptor: number,
  state: Ref.Ref<Followed>,
) =>
  Effect.gen(function* () {
    const before = yield* Ref.get(state)
    const arrived = yield* files.readFrom(descriptor, before.position)
    const bytes = joined(before.pending, arrived)
    const split = Arr.findLastIndex(Arr.fromIterable(bytes), isNewline)
    yield* Ref.set(state, {
      position: before.position + arrived.byteLength,
      pending: Option.match(split, {
        onNone: () => bytes,
        onSome: (index) => bytes.subarray(index + 1),
      }),
    })
    yield* Effect.forEach(linesBefore(bytes, split), show, { discard: true })
  })

/** The partial line left at the end, shown when there is one. */
const lastLine = (
  state: Ref.Ref<Followed>,
  show: (line: string) => Effect.Effect<void>,
) =>
  Effect.flatMap(Ref.get(state), (followed) =>
    followed.pending.byteLength > 0
      ? show(lenientUtf8(followed.pending))
      : Effect.void,
  )

/** The complete lines of `bytes` before the newline at `split`, if any. */
const linesBefore = (
  bytes: Uint8Array,
  split: Option.Option<number>,
): ReadonlyArray<string> =>
  Option.match(split, {
    onNone: () => [],
    onSome: (index) =>
      String.split(lenientUtf8(bytes.subarray(0, index)), "\n"),
  })

/** `first` then `second`, as one array of bytes. */
const joined = (first: Uint8Array, second: Uint8Array): Uint8Array =>
  Uint8Array.from(
    Arr.appendAll(Arr.fromIterable(first), Arr.fromIterable(second)),
  )

/** Whether a byte is the newline. */
const isNewline = (byte: number): boolean => byte === newline
