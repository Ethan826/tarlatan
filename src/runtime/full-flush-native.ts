// macOS's full flush as libc gives it, bound through `bun:ffi`
// (dogfood-38 ruling 2; docs/dependency-intake.md, "bun:ffi"):
// `fcntl(fd, F_FULLFSYNC)`, and `__error()`, which returns the address of
// the calling thread's errno, read right after a failed call. full-flush.ts
// decides when to call them; nothing here runs until `loadNativeFullFlush`
// is called, and it is never called on another platform.
//
// The ABI this covers: `int fcntl(int, int, ...)`
// (MacOSX.sdk/usr/include/sys/fcntl.h:605) called with its two fixed
// arguments and no variadic one. On Apple arm64 the two fixed `int`
// arguments go in registers, as for a function declared with exactly
// two, so binding it as two `i32` returning `i32` is correct. A variadic
// argument would go on the stack, which this binding cannot express: a
// third argument must never be added here.
import { dlopen, read } from "bun:ffi"
import { Array as Arr, Predicate } from "effect"

/** The two native calls of the full flush. */
export interface NativeFullFlush {
  /**
   * `fcntl(descriptor, command)` with no third argument: -1 on failure,
   * with errno set.
   */
  readonly fcntl: (descriptor: number, command: number) => number
  /** The calling thread's errno, as the last failed call left it. */
  readonly errno: () => number
}

/**
 * fcntl(2)'s `F_FULLFSYNC`: "fsync + ask the drive to flush to the media"
 * (MacOSX.sdk/usr/include/sys/fcntl.h:259).
 */
export const fullFsyncCommand = 51

/** What fcntl(2) returns when it fails. */
export const fcntlFailed = -1

/**
 * libc on macOS, by its install name; dyld serves it from the shared
 * cache.
 */
export const systemLibrary = "/usr/lib/libSystem.B.dylib"

/**
 * The symbols bound and their signatures: `fcntl` with its two fixed
 * `int` arguments only (see the module comment), and `__error`, which
 * takes nothing and returns `int *`.
 */
export const fullFlushSymbols = {
  fcntl: { args: ["i32", "i32"], returns: "i32" },
  __error: { args: Arr.empty(), returns: "ptr" },
} as const

/**
 * Opens libc and binds {@link fullFlushSymbols}; throws, as `dlopen`
 * does, when the library or a symbol cannot be loaded. An `fcntl` result
 * that is not a number reads as a failure, and errno reads as 0 when its
 * address is null.
 */
export const loadNativeFullFlush = (): NativeFullFlush => {
  const { symbols } = dlopen(systemLibrary, fullFlushSymbols)
  return {
    fcntl: (descriptor, command) =>
      numberOr(symbols.fcntl(descriptor, command), fcntlFailed),
    errno: () => errnoAt(symbols.__error()),
  }
}

/** `value` when it is a number, otherwise `fallback`. */
const numberOr = (value: number | null, fallback: number): number =>
  Predicate.isNumber(value) ? value : fallback

/** The errno at `address`; 0 when the address is null. */
const errnoAt = (address: number | null): number =>
  Predicate.isNumber(address) ? read.i32(address, 0) : 0
