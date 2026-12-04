// The text of a `tl-test` launch file, read as strict UTF-8 through a
// descriptor opened without blocking or following a link. It stands apart
// from the path checks in test-paths.ts, which share its failure reason.
import { Effect, Predicate } from "effect"
import { constants, fstatSync, openSync, readFileSync } from "node:fs"
import { TextDecoder } from "node:util"
import { TestDidNotStart } from "../domain/test-runs.ts"
import { closeDescriptor } from "./test-output.ts"

/**
 * The launch file's text, read as UTF-8 through a descriptor opened
 * without blocking and without following a link: a FIFO or anything else
 * that is not a regular file is refused before any read, so it cannot
 * hold `tl-test` (D3, review finding F5). Fails with
 * {@link TestDidNotStart}.
 */
export const readLaunchText = (
  path: string,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.acquireUseRelease(
    Effect.try({
      try: () =>
        openSync(
          path,
          constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
        ),
      catch: launchUnreadable,
    }),
    launchTextAt,
    closeDescriptor,
  )

/** A thrown value's message. */
export const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason

/**
 * The launch file's text through `descriptor`, when fstat finds a regular file.
 */
const launchTextAt = (
  descriptor: number,
): Effect.Effect<string, TestDidNotStart> =>
  Effect.flatMap(
    Effect.try({
      try: () => fstatSync(descriptor).isFile(),
      catch: launchUnreadable,
    }),
    (isFile) =>
      isFile
        ? Effect.try({
            try: () => strictDecoder.decode(readFileSync(descriptor)),
            catch: launchUnreadable,
          })
        : Effect.fail(
            new TestDidNotStart({
              reason: "the launch file is not a regular file",
            }),
          ),
  )

/** The launch file could not be opened or read. */
const launchUnreadable = (cause: unknown) =>
  new TestDidNotStart({
    reason: `the launch file cannot be read (${reasonOf(cause)})`,
  })

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/**
 * The launch file's decoder: strict, so bytes that are not UTF-8 make it
 * unreadable.
 */
const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
