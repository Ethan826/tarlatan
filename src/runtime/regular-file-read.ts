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
import { Array as Arr, Effect, Option, Predicate } from "effect"
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs"
import { PathUnreadable } from "../domain/worktree.ts"

/**
 * Reads the regular file at `path` through one descriptor that never
 * blocks and never follows a link at the last component: its bytes, or
 * none when nothing, a link, a FIFO, a directory, a socket or any other
 * non-regular entry is there. Fails with `PathUnreadable` on any other
 * failure, such as EACCES.
 */
export type ReadRegularFile = (path: string) => Effect.Effect<Option.Option<Uint8Array>, PathUnreadable>

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The error codes of an open that mean no regular file is at the path:
 * nothing there (ENOENT, ENOTDIR), a link (ELOOP, from O_NOFOLLOW), and a
 * socket (ENXIO on Linux, EOPNOTSUPP on macOS).
 */
const notRegularCodes: ReadonlyArray<string> = ["ENOENT", "ENOTDIR", "ELOOP", "ENXIO", "EOPNOTSUPP"]

/**
 * The production {@link ReadRegularFile}: opened with O_RDONLY |
 * O_NONBLOCK | O_NOFOLLOW, judged by fstat(2), read through the
 * descriptor, which is closed on every path.
 */
export const readRegularFile: ReadRegularFile = (path) =>
  Effect.catch(
    Effect.acquireUseRelease(
      attempt(() => openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)),
      (descriptor) => attempt(() => regularFrom(descriptor)),
      (descriptor) =>
        Effect.sync(() => {
          closeSync(descriptor)
        }),
    ),
    (cause) => (isNotRegular(cause) ? Effect.succeed(Option.none()) : Effect.fail(unreadable(path, cause))),
  )

/** The descriptor's bytes when fstat finds a regular file, none otherwise. */
const regularFrom = (descriptor: number): Option.Option<Uint8Array> =>
  fstatSync(descriptor).isFile() ? Option.some(readFileSync(descriptor)) : Option.none()

/** Runs a throwing platform call, keeping what it threw. */
const attempt = <A>(call: () => A): Effect.Effect<A, unknown> => Effect.try({ try: call, catch: (cause) => cause })

/** Whether a thrown value is an open's report that no regular file is at the path. */
const isNotRegular = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") && Predicate.isString(cause.code) && Arr.contains(notRegularCodes, cause.code)

/** A thrown value as the typed failure for `path`. */
const unreadable = (path: string, cause: unknown) =>
  new PathUnreadable({
    path,
    reason: Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message) ? cause.message : unknownReason,
  })
