// The reads only a launch with test commands makes of tarlatan's own
// process, its working directory and its user id, are left unrun when
// production is built (C10; dogfood-11 correction 5, finding F3): a
// command without test commands makes neither, and neither can fail it.
// Each read here counts its runs; building production over a configuration
// without test commands leaves both counts at zero, and the context's
// roots run the injected reads only when asked.
import { describe, expect, it } from "@effect/vitest"
import { Effect, MutableRef } from "effect"
import { productionWith } from "../../src/program/production.ts"
import { type TestRootReads } from "../../src/program/production-reads.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { type Layout, withLayout } from "./production-harness-layout.ts"

/** The working directory the counting read gives. */
const counted = "/counted/working/directory"

/** The user id the counting read gives. */
const countedUid = 4242

/** Reads that count each run in `runs`. */
const countingReads = (runs: MutableRef.MutableRef<number>): TestRootReads => ({
  workingDirectory: Effect.sync(() => {
    MutableRef.increment(runs)
    return counted
  }),
  userId: Effect.sync(() => {
    MutableRef.increment(runs)
    return countedUid
  }),
})

/** Builds production for `layout` with counting reads, and checks what ran. */
const builtWithoutReading = (layout: Layout) =>
  Effect.scoped(
    Effect.gen(function* () {
      const runs = MutableRef.make(0)
      const built = yield* productionWith(countingReads(runs))(
        layout.configPath,
        { PATH: "/usr/bin:/bin", HOME: layout.root },
        false,
      )
      expect(built.config.testCommands).toEqual([])
      expect(MutableRef.get(runs)).toBe(0)
      expect(yield* built.context.settings.testRoots.workingDirectory).toBe(
        counted,
      )
      expect(yield* built.context.settings.testRoots.clientArea).toBe(
        `/private/tmp/claude-${String(countedUid)}`,
      )
      expect(MutableRef.get(runs)).toBe(2)
    }),
  )

describe("production's test roots (finding F3)", () => {
  it.effect(
    "building production without test commands reads neither the working " +
      "directory nor the user id",
    () => withLayout(builtWithoutReading),
    endToEndMillis,
  )
})
