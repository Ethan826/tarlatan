// The platform facts a `tl-test` run relies on (dogfood-10 rulings 5 and
// 7; review findings F1 and F5 of correction 2): the signal numbers
// Features names an exit status by come from the platform, and the
// holder ignores every catchable signal that would end or stop it.
import { describe, expect, it } from "@effect/vitest"
import {
  holderIgnoredSignals,
  platformSignalNumbers,
} from "../../src/runtime/test-events.ts"

/**
 * Catchable signals whose default action ends or stops a process, on
 * macOS or Linux, the fault signals left out (R4(c)), written out here
 * without reading the module's list.
 */
const endingSignals = [
  "SIGHUP",
  "SIGINT",
  "SIGQUIT",
  "SIGTRAP",
  "SIGABRT",
  "SIGUSR1",
  "SIGUSR2",
  "SIGPIPE",
  "SIGALRM",
  "SIGTERM",
  "SIGSTKFLT",
  "SIGTSTP",
  "SIGTTIN",
  "SIGTTOU",
  "SIGXCPU",
  "SIGXFSZ",
  "SIGVTALRM",
  "SIGPROF",
  "SIGIO",
  "SIGPOLL",
  "SIGPWR",
  "SIGSYS",
  "SIGEMT",
  "SIGLOST",
]

/** The holder's list, read as names. */
const ignored: ReadonlyArray<string> = holderIgnoredSignals

/** Signals no process can catch, and those whose default action leaves a
 * process running. */
const neverIgnored = [
  "SIGKILL",
  "SIGSTOP",
  "SIGCHLD",
  "SIGCONT",
  "SIGWINCH",
  "SIGURG",
  "SIGINFO",
]

/** The fault signals, which keep their default action in the holder (the
 * owner's ruling R4(c)). */
const faultSignals = ["SIGSEGV", "SIGBUS", "SIGFPE", "SIGILL"]

describe("the platform's signal numbers (F5 of correction 2)", () => {
  it("are the platform's, SIGXCPU among them at 24 on macOS and Linux", () => {
    expect(platformSignalNumbers.SIGXCPU).toBe(24)
    expect(platformSignalNumbers.SIGKILL).toBe(9)
    expect(platformSignalNumbers.SIGTERM).toBe(15)
  })
})

describe("the signals the holder ignores (F1 of correction 2)", () => {
  it(
    "cover every catchable signal of this platform that would end or stop " +
      "it",
    () => {
      const present = endingSignals.filter(
        (signal) => signal in platformSignalNumbers,
      )
      expect(present.length).toBeGreaterThanOrEqual(15)
      expect(present.filter((signal) => !ignored.includes(signal))).toEqual([])
    },
  )

  it(
    "leave out the signals no process can catch and those that leave it " +
      "running",
    () => {
      expect(ignored.filter((signal) => neverIgnored.includes(signal))).toEqual(
        [],
      )
    },
  )

  it(
    "leave the fault signals at their default action (R4(c), F2 of " +
      "correction 3)",
    () => {
      expect(ignored.filter((signal) => faultSignals.includes(signal))).toEqual(
        [],
      )
    },
  )
})
