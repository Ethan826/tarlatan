// What production reads of tarlatan's own process and environment: the
// roots a test launch may use and the fresh ids; apart from the wiring so
// a test can inject the reads.
import { Clock, Effect, Option, Random, Record } from "effect"
import { clientAreaOf } from "../features/test-launch-paths.ts"
import { runningTarlatanRoot } from "../runtime/test-launch-files.ts"
import type { TestRoots } from "./session-context.ts"

/**
 * The reads only a launch with test commands makes of tarlatan's own
 * process (dogfood-11 ruling 4, owner's ruling R2): its working directory
 * and its user id. Injected so a test can show that building production
 * runs neither (C10; correction 5, finding F3).
 */
export interface TestRootReads {
  readonly workingDirectory: Effect.Effect<string>
  readonly userId: Effect.Effect<number>
}

/** The radix of the id parts: digits and lower-case letters. */
const idRadix = 36

/** The random part of an id is below this bound (2^31). */
const idRandomBound = 2_147_483_648

/**
 * A fresh id slug: the wall clock and a random number, each in base 36,
 * joined by a hyphen. Unique enough for one owner's commands, which run
 * one at a time under the lock.
 */
export const newId = Effect.gen(function* () {
  const millis = yield* Clock.currentTimeMillis
  const random = yield* Random.nextIntBetween(0, idRandomBound)
  return `${millis.toString(idRadix)}-${random.toString(idRadix)}`
})

/**
 * The scratch directory under `HOME`, where launches make their temporary
 * directories (ruling 3).
 */
const scratchUnderHome = ".tarlatan/scratch"

/**
 * The roots of a launch with test commands in production (dogfood-11
 * rulings 2 to 4): tarlatan's `HOME`, the scratch directory
 * `<HOME>/.tarlatan/scratch`, both none when `HOME` is unset, the
 * running tarlatan's own root, from its Runtime module's location, and
 * its working directory, `reads.workingDirectory` (correction 3, finding
 * F3), and the client's own area, `/private/tmp/claude-<uid>` (owner's
 * ruling R2, correction 4, finding F1), the last two as reads left unrun
 * (correction 5, finding F3).
 */
export const testRootsOf = (
  environment: Readonly<Record<string, string>>,
  reads: TestRootReads,
): TestRoots => {
  const home = Record.get(environment, "HOME")
  return {
    home,
    scratchRoot: Option.map(
      home,
      (directory) => `${directory}/${scratchUnderHome}`,
    ),
    tarlatanRoot: runningTarlatanRoot,
    workingDirectory: reads.workingDirectory,
    clientArea: Effect.map(reads.userId, clientAreaOf),
  }
}
