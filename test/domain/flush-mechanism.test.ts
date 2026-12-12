// Dogfood-38 ruling 2, the mechanism choice: one pure function of the
// platform's name. macOS gives the full flush with fallback; every other
// platform, and any name that is not exactly macOS's, gives `fsync`.
// Counterexamples: a flag instead of the platform; Linux given the full
// flush. New behavior; at the base (v0.3.7) the module does not exist, so
// the base run needs a stub of `src/domain/flush-mechanism.ts`.
import { describe, expect, it } from "@effect/vitest"
import {
  flushMechanismFor,
  macosPlatform,
} from "../../src/domain/flush-mechanism.ts"

const mechanisms = {
  fullFlushWithFallback: "the full flush with fallback",
  fsync: "fsync",
}

describe("flushMechanismFor", () => {
  it("names macOS as Node's os.platform() does", () => {
    expect(macosPlatform).toBe("darwin")
  })

  it("gives the full flush with fallback on macOS", () => {
    expect(flushMechanismFor("darwin", mechanisms)).toBe(
      "the full flush with fallback",
    )
  })

  it.each([
    "linux",
    "freebsd",
    "openbsd",
    "netbsd",
    "sunos",
    "aix",
    "android",
    "win32",
    "",
    "Darwin",
    "darwin ",
    "macos",
  ])("gives fsync on %j", (platform) => {
    expect(flushMechanismFor(platform, mechanisms)).toBe("fsync")
  })

  it("returns the mechanism it was given, whatever its type", () => {
    const fullFlushWithFallback = () => "full"
    const fsync = () => "plain"
    const given = { fullFlushWithFallback, fsync }
    expect(flushMechanismFor("darwin", given)).toBe(fullFlushWithFallback)
    expect(flushMechanismFor("linux", given)).toBe(fsync)
  })
})
