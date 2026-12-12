// Dogfood-38 ruling 2 and 3, the real flush through the production
// wiring (task review F6), and the `bun:ffi` tripwire. Production's own
// calls, wrapped in spies, go through `productionFlushWith`, which reads
// the platform and chooses the mechanism as production does. On macOS the
// production binding (`loadNativeFullFlush`, not a copy of its
// declaration) returns 0 for `fcntl(fd, 51)` on a real file in the
// temporary directory (APFS on the owner's Mac), the spy shows that
// descriptor and command, and fsync is called zero times; a whole publish
// shows the same for its regular file, and for its directory either the
// same or, as ruling 2 allows a directory descriptor, an errno and the
// fallback fsync on that same descriptor with the one stderr line naming
// the directory (review mxjvnw55-k2rhra F5). On any other platform
// (the coordinator's Linux container) the same test shows fsync on that
// descriptor and zero native loader calls. Each platform has its own
// expected record, so the test cannot pass whatever the platform does.
//
// The ABI covered: `int fcntl(int, int, ...)` called with its two fixed
// arguments and no variadic one, bound as `(i32, i32) -> i32`, which on
// Apple arm64 passes both in registers; the binding's declaration is
// asserted to hold exactly those two arguments. The tripwire covers both
// libc symbols ruling 3 allows (as amended by the owner, R3): `fcntl`, and
// `__error`, Apple's errno accessor, used only to name the errno in the
// fallback's stderr line. Each declaration is asserted, and on macOS each
// symbol is loaded and called through the production binding: `fcntl` on
// a descriptor no file has gives -1 and `__error` then reads EBADF (9). A
// Bun upgrade that breaks either symbol or its declaration fails here.
//
// New behavior; at the base (v0.3.7) none of these modules exists, so the
// base run needs stubs of `src/program/production-flush.ts`,
// `src/runtime/full-flush.ts` and `full-flush-native.ts`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result } from "effect"
import { closeSync, openSync, readFileSync, writeSync } from "node:fs"
import { platform } from "node:os"
import {
  flushOn,
  productionFlushWith,
} from "../../src/program/production-flush.ts"
import {
  fullFlushSymbols,
  fullFsyncCommand,
  loadNativeFullFlush,
  systemLibrary,
} from "../../src/runtime/full-flush-native.ts"
import {
  hostPlatform,
  productionFlushCalls,
} from "../../src/runtime/full-flush.ts"
import { reasonOf } from "../../src/runtime/state-file-failure.ts"
import { stateFilesWith } from "../../src/runtime/state-files.ts"
import {
  callsOver,
  type FcntlCall,
  spying,
  succeeding,
  throwingLoad,
} from "../runtime/flush-spies.ts"
import { withScratch } from "../runtime/scratch-directory.ts"

const onMacos = platform() === "darwin"

const bytes = new Uint8Array([0x61, 0x62, 0x63])

/** A descriptor no file has. */
const invalidDescriptor = 2_147_483_647

/** macOS's EBADF, "Bad file descriptor" (`<sys/errno.h>`). */
const ebadf = 9

/** What a spy recorded, as one value to compare. */
const recordOf = (spy: ReturnType<typeof spying>) => ({
  loads: spy.loads,
  fcntls: spy.fcntls,
  fsyncs: spy.fsyncs,
  warned: spy.warned,
})

/** What one real flush of `descriptor` must leave, on this platform. */
const expectedFlush = (descriptor: number) =>
  onMacos
    ? {
        loads: ["load"],
        fcntls: [{ descriptor, command: 51, result: 0 }],
        fsyncs: [],
        warned: [],
      }
    : { loads: [], fcntls: [], fsyncs: [descriptor], warned: [] }

const flushesARealFile = (dir: string) =>
  Effect.sync(() => {
    const spy = spying(productionFlushCalls)
    const flush = productionFlushWith(spy.calls)
    const path = `${dir}/real.txt`
    const descriptor = openSync(path, "w")
    writeSync(descriptor, bytes, 0, bytes.byteLength)
    flush(descriptor, path)
    closeSync(descriptor)
    expect(hostPlatform).toBe(platform())
    expect(recordOf(spy)).toEqual(expectedFlush(descriptor))
    expect(readFileSync(path, "utf8")).toBe("abc")
  })

/** The start of the fallback line for `path`, its errno left open. */
const fallbackStart = (path: string) =>
  `tarlatan: F_FULLFSYNC failed on ${path} (errno `

/**
 * What the directory's flush may leave on macOS, given its `fcntl`
 * (review mxjvnw55-k2rhra F5): ruling 2 allows a directory descriptor to
 * succeed, or to fail with an errno and take the fallback on the same
 * descriptor with the one stderr line naming the directory.
 */
const directoryOutcome = (dir: string, call: FcntlCall | undefined) =>
  call?.result === 0
    ? { command: 51, fsyncs: [], warnedFor: [] }
    : {
        command: 51,
        fsyncs: [call?.descriptor],
        warnedFor: [fallbackStart(dir)],
      }

/** What a real publish must leave, on this platform. */
const expectedPublish = (dir: string, directoryCall: FcntlCall | undefined) =>
  onMacos
    ? {
        loads: ["load"],
        fcntlCount: 2,
        // The regular file: strict, as in the real-file test.
        file: { command: 51, result: 0 },
        // The directory: native success, or the fallback on its descriptor.
        directory: directoryOutcome(dir, directoryCall),
      }
    : {
        loads: [],
        fcntlCount: 0,
        file: undefined,
        directory: { command: undefined, fsyncs: 2, warnedFor: [] },
      }

const publishesForReal = (dir: string) =>
  Effect.gen(function* () {
    const spy = spying(productionFlushCalls)
    const files = stateFilesWith(productionFlushWith(spy.calls))
    yield* files.publish(`${dir}/published.txt`, bytes)
    expect(readFileSync(`${dir}/published.txt`, "utf8")).toBe("abc")
    const [fileCall, directoryCall] = spy.fcntls
    expect({
      loads: spy.loads,
      fcntlCount: spy.fcntls.length,
      file:
        fileCall === undefined
          ? undefined
          : { command: fileCall.command, result: fileCall.result },
      directory: {
        command: directoryCall?.command,
        fsyncs: onMacos ? spy.fsyncs : spy.fsyncs.length,
        warnedFor: spy.warned.map((line) =>
          line.slice(0, fallbackStart(dir).length),
        ),
      },
    }).toEqual(expectedPublish(dir, directoryCall))
  })

/**
 * On macOS, what the production binding gives for a descriptor no file
 * has: `fcntl`'s result and the errno read after it, or the message a
 * failed load or call threw, so a load failure reaches the assertion
 * rather than throwing before it (gate mxjyz4io-rtrfvn F3). None
 * elsewhere, where the native loader is never called.
 */
const badDescriptorRead = () => {
  if (!onMacos) return Option.none()
  const probe = Result.try(() => {
    const native = loadNativeFullFlush()
    const result = native.fcntl(invalidDescriptor, fullFsyncCommand)
    return { result, errno: native.errno() }
  })
  const outcome = Result.match(probe, {
    onSuccess: (read) => ({ loaded: true, read }),
    onFailure: (error) => ({ loaded: false, reason: reasonOf(error) }),
  })
  return Option.some(outcome)
}

/** A loader whose native full flush always succeeds. */
const succeedingLoad = () => succeeding

/** What {@link badDescriptorRead} must give on macOS. */
const macosRead = { loaded: true, read: { result: -1, errno: ebadf } }

describe("the real flush through the production wiring (ruling 2)", () => {
  it.effect(
    "flushes a real file with fcntl(fd, 51) returning 0 and no fsync on " +
      "macOS, and with fsync and no native load elsewhere",
    () => withScratch(flushesARealFile),
  )
  it.effect(
    "publishes for real: file and directory by the platform's mechanism",
    () => withScratch(publishesForReal),
  )
})

describe("the bun:ffi binding (ruling 3's tripwire)", () => {
  it("binds fcntl with its two fixed int arguments, __error with none", () => {
    expect(fullFlushSymbols.fcntl).toEqual({
      args: ["i32", "i32"],
      returns: "i32",
    })
    expect(fullFlushSymbols.__error).toEqual({ args: [], returns: "ptr" })
    expect(fullFsyncCommand).toBe(51)
    expect(systemLibrary).toBe("/usr/lib/libSystem.B.dylib")
  })

  it("calls both symbols on macOS: failed fcntl, then __error's EBADF", () => {
    expect(badDescriptorRead()).toEqual(
      onMacos ? Option.some(macosRead) : Option.none(),
    )
  })
})

describe("flushOn chooses by the platform's name (ruling 2)", () => {
  it("gives fsync and never the loader for linux", () => {
    const spy = spying(callsOver(throwingLoad, () => undefined))
    flushOn("linux", spy.calls)(7, "/state/file")
    expect(recordOf(spy)).toEqual({
      loads: [],
      fcntls: [],
      fsyncs: [7],
      warned: [],
    })
  })

  // Gate mxjyz4io-rtrfvn F3: the fsync behind the spy records and returns,
  // as linux's does, so a darwin mechanism that wrongly calls fsync on the
  // made-up descriptor 7 fails at the record's assertion, not with EBADF.
  it("gives the full flush for darwin", () => {
    const spy = spying(callsOver(succeedingLoad, () => undefined))
    flushOn("darwin", spy.calls)(7, "/state/file")
    expect(recordOf(spy)).toEqual({
      loads: ["load"],
      fcntls: [{ descriptor: 7, command: 51, result: 0 }],
      fsyncs: [],
      warned: [],
    })
  })
})
