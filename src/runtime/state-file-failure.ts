// The failure of a state file call and the one helper that makes it: a
// file call run as an effect whose thrown error becomes `StateFileFailed`.
// The reads and the publish in state-files.ts and state-file-publish.ts
// share it.
import { Effect, Predicate, Schema } from "effect"

/** A state file could not be written, flushed, renamed or read. */
export class StateFileFailed extends Schema.TaggedError<StateFileFailed>()(
  "StateFileFailed",
  {
    /** The final path being published or read. */
    path: Schema.String,
    reason: Schema.String,
  },
) {}

/** The reason recorded when a thrown value carries no message. */
const unknownReason = "unknown error"

/** Runs a file call, turning what it throws into {@link StateFileFailed}. */
export const attempt = <A>(
  path: string,
  call: () => A,
): Effect.Effect<A, StateFileFailed> =>
  Effect.try({
    try: call,
    catch: (cause) => new StateFileFailed({ path, reason: reasonOf(cause) }),
  })

/** A thrown value's message. */
export const reasonOf = (cause: unknown): string =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? cause.message
    : unknownReason
