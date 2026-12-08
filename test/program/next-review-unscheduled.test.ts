// F1 of correction 4 (dogfood-28 ruling 2): the Codex reviewer's steps
// belong to a review the schedule names with Codex. With no open session
// the schedule names no review, and the `review` line keeps the reason the
// rules give, `WrongState` exactly, as before this slice, even where the
// log phase passes, the worktree check passes, the installed Codex is the
// configured pin and that pin is unverified (the reviewer when no review is
// scheduled is inventory #13, left to the v0.4 design). Counterexample: the
// pin step run on every `review` line whose client falls back to Codex,
// which shows `CodexPinUnverified` instead.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { NextRefused } from "../../src/domain/next.ts"
import { Review } from "../../src/domain/session.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { lineOf } from "./next-order-fixtures.ts"
import { pinnedTo, unverifiedPin } from "./next-order-harness.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** `--version`'s output for the unverified pin. */
const installedUnverified = {
  exitCode: 0,
  stdout: `${unverifiedPin}\n`,
  stderr: "",
}

/**
 * `harness`'s status with the unverified Codex pin configured and that
 * version installed, so the pin matches and only its verification fails.
 */
const unverifiedInstalled = (harness: Harness): StatusContext => {
  const status = pinnedTo(harness, unverifiedPin).status
  const { readClientVersion } = status.capabilities
  return {
    ...status,
    capabilities: {
      ...status.capabilities,
      readClientVersion: (client) =>
        client === Clients.Codex
          ? Effect.succeed(installedUnverified)
          : readClientVersion(client),
    },
  }
}

const noSession = (harness: Harness) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, unverifiedInstalled(harness))
    const line = lineOf(summary, Schema.is(Review))
    expect(Option.flatMap(line, (judged) => judged.scheduled)).toEqual(
      Option.none(),
    )
    expect(Option.map(line, (judged) => judged.verdict)).toEqual(
      Option.some(new NextRefused({ refusals: ["WrongState"] })),
    )
  })

describe("next runs the Codex reviewer's steps on scheduled reviews", () => {
  it.effect("keeps WrongState on the review line with no open session", () =>
    withHarness({}, noSession),
  )
})
