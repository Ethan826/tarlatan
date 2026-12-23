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

/**
 * One chunk of a partial line and the chunks that arrived before it: a
 * persistent list, newest first, so adding a chunk shares every earlier one
 * and copies none (correction finding F4).
 */
export interface PendingChunk {
  readonly chunk: Uint8Array
  readonly before: Pending
}

/** The chunks of a partial line, newest first; none when there is none. */
export type Pending = Option.Option<PendingChunk>

/** No partial line. */
export const noPending: Pending = Option.none()

/**
 * Where a follow stands: the next position to read, and the chunks of the
 * partial line, each scanned once already and joined only when a newline
 * completes the line (C3 of dogfood-27).
 */
interface Followed {
  readonly position: number
  readonly pending: Pending
}

/**
 * Finds the last newline in bytes that just arrived, none when they hold
 * none. Each byte the output gains is handed to it once.
 */
export type NewlineScan = (arrived: Uint8Array) => Option.Option<number>

/** How often a running entry's output is read, in milliseconds. */
const followPollMillis = 200

/** The newline byte. */
const newline = 0x0a

/** The last newline in `arrived`, scanned from its end; none without one. */
export const lastNewlineIn: NewlineScan = (arrived) =>
  Arr.findLastIndex(Arr.fromIterable(arrived), isNewline)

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
) => followOutputWith(lastNewlineIn)(files, show, descriptor)

/**
 * {@link followOutput} with `scan` finding each read's last newline, so a
 * test can count the bytes scanned apart from the bytes read: each byte is
 * scanned once, when it arrives, never again with the line it belongs to
 * (C3 of dogfood-27).
 */
export const followOutputWith =
  (scan: NewlineScan) =>
  (
    files: CheckFiles,
    show: (line: string) => Effect.Effect<void>,
    descriptor: number,
  ) =>
    Effect.gen(function* () {
      const state = yield* Ref.make<Followed>({
        position: 0,
        pending: noPending,
      })
      const step = followStep({ scan, files, show }, descriptor, state)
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

/** What a follow's step reads with, scans with and shows lines with. */
interface Follower {
  readonly scan: NewlineScan
  readonly files: CheckFiles
  readonly show: (line: string) => Effect.Effect<void>
}

/**
 * One read of what arrived, its complete lines shown: only the bytes that
 * arrived are scanned; the partial line before them is kept as chunks and
 * joined once, with the arrived bytes up to their last newline, when that
 * newline completes it.
 */
const followStep = (
  follower: Follower,
  descriptor: number,
  state: Ref.Ref<Followed>,
) =>
  Effect.gen(function* () {
    const before = yield* Ref.get(state)
    const arrived = yield* follower.files.readFrom(descriptor, before.position)
    const split = follower.scan(arrived)
    yield* Ref.set(state, {
      position: before.position + arrived.byteLength,
      pending: Option.match(split, {
        onNone: () => pendingWith(before.pending, arrived),
        onSome: (index) => pendingWith(noPending, arrived.subarray(index + 1)),
      }),
    })
    yield* Effect.forEach(
      linesBefore(before.pending, arrived, split),
      follower.show,
      { discard: true },
    )
  })

/** The partial line left at the end, shown when there is one. */
const lastLine = (
  state: Ref.Ref<Followed>,
  show: (line: string) => Effect.Effect<void>,
) =>
  Effect.flatMap(Ref.get(state), (followed) =>
    Option.isSome(followed.pending)
      ? show(lenientUtf8(pendingBytes(followed.pending)))
      : Effect.void,
  )

/**
 * The complete lines the newline at `split` in `arrived` ends: the partial
 * line `pending` then `arrived` up to that newline, split at its newlines;
 * none without one.
 */
const linesBefore = (
  pending: Pending,
  arrived: Uint8Array,
  split: Option.Option<number>,
): ReadonlyArray<string> =>
  Option.match(split, {
    onNone: () => Arr.empty(),
    onSome: (index) => {
      const line = pendingWith(pending, arrived.subarray(0, index))
      return String.split(lenientUtf8(pendingBytes(line)), "\n")
    },
  })

/**
 * `pending` with `chunk` after its chunks, unless `chunk` is empty: one new
 * node that shares `pending` whole, in constant time (correction finding
 * F4).
 */
export const pendingWith = (pending: Pending, chunk: Uint8Array): Pending =>
  chunk.byteLength > 0 ? Option.some({ chunk, before: pending }) : pending

/**
 * The chunks of `pending` as one array of bytes in the order they arrived,
 * each byte copied once: the list is walked once, with no recursion, and
 * its chunks joined once.
 */
export const pendingBytes = (pending: Pending): Uint8Array =>
  Uint8Array.from(
    Arr.flatMap(Arr.reverse(Arr.unfold(pending, newestOf)), bytesOf),
  )

/** The newest chunk of `rest` and the chunks before it; none when empty. */
const newestOf = (
  rest: Pending,
): Option.Option<readonly [Uint8Array, Pending]> =>
  Option.map(rest, (node) => [node.chunk, node.before])

/** A chunk's bytes. */
const bytesOf = (chunk: Uint8Array): ReadonlyArray<number> =>
  Arr.fromIterable(chunk)

/** Whether a byte is the newline. */
const isNewline = (byte: number): boolean => byte === newline
