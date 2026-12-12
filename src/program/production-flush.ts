// Production's flush (dogfood-38 ruling 2): Runtime reads the platform's
// name, Domain's `flushMechanismFor` chooses the mechanism from it, and
// this module builds that one flush for the process and the state files
// over it. Every production flush is this value: the state-file publish
// (production-capabilities.ts), the target binding (target-binding.ts)
// and the `tl-test` launcher (test-launch-writing.ts). One value, so the
// fallback's stderr line is written once in a process.
import { flushMechanismFor } from "../domain/flush-mechanism.ts"
import {
  type Flush,
  type FlushCalls,
  fsyncFlushWith,
  fullFlushWith,
  hostPlatform,
  productionFlushCalls,
} from "../runtime/full-flush.ts"
import { type StateFiles, stateFilesWith } from "../runtime/state-files.ts"

/**
 * The flush for `platform` over `calls`: on macOS the full flush with its
 * fallback to fsync, on every other platform fsync alone, which never
 * calls the native loader. Building either calls nothing.
 */
export const flushOn = (platform: string, calls: FlushCalls): Flush =>
  flushMechanismFor(platform, {
    fullFlushWithFallback: fullFlushWith(calls),
    fsync: fsyncFlushWith(calls),
  })

/**
 * The flush of the platform tarlatan runs on, over `calls`; a test
 * passes production's calls wrapped in spies.
 */
export const productionFlushWith = (calls: FlushCalls): Flush =>
  flushOn(hostPlatform, calls)

/** Production's flush: the platform's mechanism over the real calls. */
export const productionFlush: Flush = productionFlushWith(productionFlushCalls)

/** Production's state files, every publish flushed with that flush. */
export const productionStateFiles: StateFiles = stateFilesWith(productionFlush)
