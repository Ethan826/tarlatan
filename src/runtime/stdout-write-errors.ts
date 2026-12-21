// Which errors of a `writeSync` to `tl-test`'s stdout are temporary: a full
// nonblocking descriptor or a signal, after which test-stdout.ts pauses and
// writes again until the print's deadline (the owner's ruling R4(b)). Split
// from test-stdout.ts to keep it within the module limit (dogfood-49b1).
import { Array as Arr, Predicate } from "effect"

/**
 * A write's temporary errors (a full nonblocking descriptor, a signal), tried
 * again after a pause; others are permanent.
 */
const temporaryWriteErrors: ReadonlyArray<string> = [
  "EAGAIN",
  "EWOULDBLOCK",
  "EINTR",
]

/**
 * Whether a write's error is one stdout recovers from: a full pipe or an
 * interruption.
 */
export const isTemporary = (cause: unknown): boolean =>
  Predicate.hasProperty(cause, "code") &&
  Predicate.isString(cause.code) &&
  Arr.contains(temporaryWriteErrors, cause.code)
