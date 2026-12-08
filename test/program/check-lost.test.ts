// A lost entry (dogfood-26 ruling 4, correction F2) through Program with a
// stand-in run: the holder's report that the group survived its kill is
// `Lost`, the commands after it are `Skipped` and never run, the check
// ends `NotRun(CommandLost)`, and its directory is left in place, since the
// lost group may still be in it; the next check removes it before it
// exports. Counterexample: the directory removed right after `CheckEnded`.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { existsSync } from "node:fs"
import type { ChecksSetting } from "../../src/domain/check-endings.ts"
import { RunGroupSurvived } from "../../src/domain/test-holder.ts"
import type { RunEntry } from "../../src/program/check-context.ts"
import { checkContextOf, checked, exitsZero } from "./check-harness.ts"
import { afterImplement } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Two commands, `lost` then `later`. */
const twoCommands: ChecksSetting = {
  setup: Option.none(),
  commands: [
    { name: "lost", argv: ["true"], timeoutSeconds: 30, stopOnFailure: false },
    { name: "later", argv: ["true"], timeoutSeconds: 30, stopOnFailure: false },
  ],
}

const lostThenCleaned = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const runs: Array<string> = []
    const survives: RunEntry = (run) =>
      Effect.sync(() => {
        runs.push(run.argv[0])
        return new RunGroupSurvived()
      })
    const lostCheck = yield* checked(
      checkContextOf(harness, Option.some(twoCommands), { runEntry: survives }),
    )
    expect(lostCheck.outcome).toMatchObject({
      _tag: "NotRun",
      reason: "CommandLost",
    })
    expect(lostCheck.commands).toMatchObject([
      { name: "lost", ending: { _tag: "Lost", reason: "RunGroupSurvived" } },
      { name: "later", ending: { _tag: "Skipped" }, durationMs: 0 },
    ])
    expect(runs).toEqual(["true"])
    const leftover = `${harness.dir}/checks/${lostCheck.opId}`
    expect(existsSync(leftover)).toBe(true)
    const seenAtExport: Array<boolean> = []
    const next = yield* checked(
      checkContextOf(harness, Option.some(twoCommands), {
        runEntry: (run, started) => {
          seenAtExport.push(existsSync(leftover))
          return exitsZero(run, started)
        },
      }),
    )
    expect(next.outcome).toMatchObject({ _tag: "Passed" })
    expect(seenAtExport).toEqual([false, false])
    expect(existsSync(leftover)).toBe(false)
  })

describe("a lost entry (correction F2)", () => {
  it.effect(
    "skips the rest, ends NotRun and leaves its directory for the next",
    () => withHarness({ repository: true }, lostThenCleaned),
    repositoryHarnessMillis,
  )
})
