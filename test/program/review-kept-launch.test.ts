// The review brief's test sentence follows only the presence of the
// reviewed attempt's kept launch file, never its contents (dogfood-11
// ruling 10; correction 2, finding F4): a kept record that cannot be read,
// or a FIFO in its place, neither stops the review nor blocks it while the
// project lock is held, and the sentence is given. Nothing here needs a
// launch with test commands, so these run inside the agent's sandbox too.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { spawnSync } from "node:child_process"
import { chmodSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { testClaimsUnverified } from "../../src/format/test-brief.ts"
import { keptLaunchPath } from "../../src/program/test-launch.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { firstIntent } from "./session-steps.ts"

/**
 * The kept launch file of the harness's implement attempt, in the harness's
 * state directory.
 */
const keptPathOf = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* firstIntent(harness)
    return keptLaunchPath(harness.dir, yield* sessionIdOf(harness), intent.opId)
  })

/** A kept launch file with contents no one may read: mode 000. */
const unreadableRecord = (path: string) => {
  writeFileSync(path, "{}\n")
  chmodSync(path, 0o000)
}

/**
 * A FIFO at the kept launch file's path: reading it would block until a writer
 * came.
 */
const fifoRecord = (path: string) => {
  expect(
    spawnSync("/usr/bin/mkfifo", [path], { encoding: "utf8" }).status,
  ).toBe(0)
}

/**
 * Implements, plants the kept record with `plant`, reviews, and requires the
 * review brief's sentence.
 */
const reviewedWithRecord =
  (plant: (path: string) => void) => (harness: Harness) =>
    Effect.gen(function* () {
      yield* afterImplement(harness)
      const kept = yield* keptPathOf(harness)
      plant(kept)
      yield* reviewed(harness)
      const reviewLaunch = Option.getOrUndefined(
        Arr.findLast(
          harness.client.launches,
          (launch) => launch.argv[0] === Clients.Codex,
        ),
      )
      expect(reviewLaunch?.argv.at(-1)).toContain(testClaimsUnverified)
      chmodSync(kept, 0o600)
    })

describe(
  "the review brief's sentence reads only the kept launch file's presence " +
    "(correction 2, F4)",
  () => {
    it.effect(
      "gives the sentence, and the review runs, when the kept record " +
        "exists but cannot be read",
      () =>
        withHarness({ repository: true }, reviewedWithRecord(unreadableRecord)),
      repositoryHarnessMillis,
    )

    it.effect(
      "gives the sentence without blocking when a FIFO stands at the kept " +
        "record's path",
      () => withHarness({ repository: true }, reviewedWithRecord(fifoRecord)),
      repositoryHarnessMillis,
    )
  },
)
