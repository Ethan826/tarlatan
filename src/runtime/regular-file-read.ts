// The bytes of a regular file, read without ever blocking or following a
// link (dogfood-17, correction 1; correction 3, finding F2). The path is
// opened once with O_RDONLY | O_NONBLOCK | O_NOFOLLOW, the descriptor is
// judged with fstat(2) and only a regular file is read, through that one
// descriptor. A FIFO swapped in at any moment can neither block the read
// nor be read, and a link at the last component is not followed. A task
// review reads its task and include paths this way (file-presence.ts), and
// `task status` reads every file a review recorded this way, so a recorded
// handoff or draft replaced by a FIFO is reported as changed instead of
// hanging the command.
//
// A read may be given a byte cap (dogfood-18a, the owner's ruling R6): the
// size fstat reports on the open descriptor is compared with it before any
// byte is read, and a larger file fails with `FileTooLarge` unread. A file
// that grows after that fstat is read whole, and refused only when the
// bytes read pass the cap (`bytes.byteLength > maxBytes`, checked after the
// read); one that grows and stays within the cap is accepted with the
// bytes read. A file written while it is read is not otherwise detected.
import { Array as Arr, Effect, Option, Predicate, Result } from "effect"
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
} from "node:fs"
import { FileTooLarge, PathUnreadable } from "../domain/worktree-errors.ts"

/**
 * Reads the regular file at `path` through one descriptor that never
 * blocks and never follows a link at the last component: its bytes, or
 * none when nothing, a link, a FIFO, a directory, a socket or any other
 * non-regular entry is there. Fails with `PathUnreadable` on any other
 * failure, such as EACCES.
 */
export type ReadRegularFile = (
  path: string,
) => Effect.Effect<Option.Option<Uint8Array>, PathUnreadable>

/**
 * {@link ReadRegularFile} with a byte cap (the owner's ruling R6): fails
 * with `FileTooLarge` when the regular file there holds more than
 * `maxBytes`, judged on fstat(2)'s size before any byte is read.
 */
export type ReadRegularFileWithin = (
  path: string,
  maxBytes: number,
) => Effect.Effect<Option.Option<Uint8Array>, PathUnreadable | FileTooLarge>

/**
 * Reads every byte of an open descriptor; injected so a test can see whether
 * any read ran.
 */
export type ReadDescriptor = (descriptor: number) => Uint8Array

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The error codes of an open that mean no regular file is at the path:
 * nothing there (ENOENT, ENOTDIR), a link (ELOOP, from O_NOFOLLOW), and a
 * socket (ENXIO on Linux, EOPNOTSUPP on macOS).
 */
const notRegularCodes: ReadonlyArray<string> = [
  "ENOENT",
  "ENOTDIR",
  "ELOOP",
  "ENXIO",
  "EOPNOTSUPP",
]

/**
 * The production {@link ReadRegularFile}: opened with O_RDONLY |
 * O_NONBLOCK | O_NOFOLLOW, judged by fstat(2), read through the
 * descriptor, which is closed on every path.
 */
export const readRegularFile: ReadRegularFile = (path) =>
  readRegularFileThrough(readFileSync)(path)

/**
 * {@link readRegularFile} reading through `readDescriptor`, so a test can
 * see every read an uncapped inspection makes (finding F1 of review
 * mx8f6qdx-g884kb).
 */
export const readRegularFileThrough =
  (readDescriptor: ReadDescriptor): ReadRegularFile =>
  (path) =>
    withRegularDescriptor<Option.Option<Uint8Array>>(
      path,
      Option.none(),
      (descriptor) => Option.some(readDescriptor(descriptor)),
    )

/**
 * {@link ReadRegularFileWithin} reading through `readDescriptor`: opened
 * as {@link readRegularFile} opens, and the size fstat(2) reports compared
 * with `maxBytes` before `readDescriptor` runs; then the bytes read are
 * compared with it again, for a file that grew in between.
 */
export const readRegularFileWithin =
  (readDescriptor: ReadDescriptor): ReadRegularFileWithin =>
  (path, maxBytes) => {
    const tooLarge = (bytes: number) =>
      new FileTooLarge({ path, bytes, limit: maxBytes })
    const capped = (
      descriptor: number,
      size: number,
    ): Result.Result<Option.Option<Uint8Array>, FileTooLarge> =>
      size > maxBytes
        ? Result.fail(tooLarge(size))
        : withinCap(readDescriptor(descriptor), maxBytes, tooLarge)
    return Effect.flatMap(
      withRegularDescriptor(path, Result.succeed(Option.none()), capped),
      Effect.fromResult,
    )
  }

/**
 * `bytes` when they are at most `maxBytes`, refused on their length otherwise.
 */
const withinCap = (
  bytes: Uint8Array,
  maxBytes: number,
  tooLarge: (bytes: number) => FileTooLarge,
): Result.Result<Option.Option<Uint8Array>, FileTooLarge> =>
  bytes.byteLength > maxBytes
    ? Result.fail(tooLarge(bytes.byteLength))
    : Result.succeed(Option.some(bytes))

/**
 * `path` opened once without blocking or following a link: `regular` of
 * the descriptor and the size fstat reports when it is a regular file,
 * `notRegular` when nothing regular is there; the descriptor is closed on
 * every path, and any other failure is `PathUnreadable`.
 */
const withRegularDescriptor = <A>(
  path: string,
  notRegular: A,
  regular: (descriptor: number, size: number) => A,
): Effect.Effect<A, PathUnreadable> =>
  Effect.catch(
    Effect.acquireUseRelease(
      attempt(() =>
        openSync(
          path,
          constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
        ),
      ),
      (descriptor) => attempt(() => judged(descriptor, notRegular, regular)),
      (descriptor) =>
        Effect.sync(() => {
          closeSync(descriptor)
        }),
    ),
    (cause) =>
      isNotRegular(cause)
        ? Effect.succeed(notRegular)
        : Effect.fail(unreadable(path, cause)),
  )

/**
 * `regular` of the descriptor when fstat finds a regular file, `notRegular`
 * otherwise.
 */
const judged = <A>(
  descriptor: number,
  notRegular: A,
  regular: (descriptor: number, size: number) => A,
): A => {
  const status = fstatSync(descriptor)
  return status.isFile() ? regular(descriptor, status.size) : notRegular
}

/** Runs a throwing platform call, keeping what it threw. */
const attempt = <A>(call: () => A): Effect.Effect<A, unknown> =>
  Effect.try({ try: call, catch: (cause) => cause })

/**
 * Whether a thrown value is an open's report that no regular file is at the
 * path.
 */
const isNotRegular = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") &&
  Predicate.isString(cause.code) &&
  Arr.contains(notRegularCodes, cause.code)

/** A thrown value as the typed failure for `path`. */
const unreadable = (path: string, cause: unknown) =>
  new PathUnreadable({
    path,
    reason:
      Predicate.hasProperty(cause, "message") &&
      Predicate.isString(cause.message)
        ? cause.message
        : unknownReason,
  })
