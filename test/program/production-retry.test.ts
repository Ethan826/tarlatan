// `retry` through the production composition (dogfood-8b owner ruling 6;
// review B1): after an `implement` interrupted and attested ended, the
// CLI's `retry --note <reason> --attest` restores the supervisor worktree
// to the attempt's start tree, removing a file the attempt left, so
// production wires the real restorer, not a fake; it prints `StepRetried`
// and exits 0. Without `--attest` it is a usage error, exit 2.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { StepRetried } from "../../src/domain/events.ts"
import { implementerEnded, interruptedAttempt } from "./interrupted-attempt.ts"
import { cli, succeeded } from "./production-harness-run.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { withLayout } from "./production-harness-layout.ts"

/** The `StepRetried` the CLI printed. */
const printedRetried = (out: ReadonlyArray<string>) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(StepRetried))(
    Arr.join(out, "\n"),
  )

const retryRestores = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      const attempt = yield* interruptedAttempt(layout)
      yield* implementerEnded(layout)
      yield* succeeded(layout, [
        "step-ended",
        attempt.opId,
        "--grant",
        attempt.grantId,
      ])
      writeFileSync(
        `${layout.supervisor}/partial.txt`,
        "left by the ended step\n",
      )
      const usage = yield* cli(layout, ["retry", "--note", "The step stalled."])
      expect(usage.status).toBe(2)
      const run = yield* succeeded(layout, [
        "retry",
        "--note",
        "The step stalled.",
        "--attest",
      ])
      expect(yield* printedRetried(run.out)).toMatchObject({
        _tag: "StepRetried",
        endedOpId: attempt.opId,
      })
      expect(existsSync(`${layout.supervisor}/partial.txt`)).toBe(false)
    }),
  )

describe("retry in production", () => {
  // `it.live`, as every test over `interruptedAttempt`: its sleep and its
  // polls run on the clock, and under `it.effect`'s TestClock they never
  // end, so the test waited out its timeout (task review finding F6).
  it.live(
    "restores the ended attempt's start tree through the real restorer and " +
      "exits 0",
    retryRestores,
    endToEndMillis,
  )
})
