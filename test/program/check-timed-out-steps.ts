// Shared steps of the dogfood-35 Program tests: a stand-in run whose
// command passes its limit, as the holder reports it (`RunStoppedAtLimit`
// with the limit's SIGTERM sent), `tl check` over it, with `--again` when
// asked, and status's checks encoded as `status` prints them.
import { Effect, Option, Schema } from "effect"
import { SessionChecks } from "../../src/domain/check-status.ts"
import { RunStoppedAtLimit } from "../../src/domain/test-holder.ts"
import type { RunEntry } from "../../src/program/check-context.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { statusObserved } from "../../src/program/status.ts"
import { checkContextOf, checked } from "./check-harness.ts"
import { gateChecks } from "./check-gate-steps.ts"
import { type Harness } from "./session-harness-types.ts"

/** A stand-in run: every entry passes its limit with no end reported. */
export const stopsAtLimit: RunEntry = () =>
  Effect.succeed(new RunStoppedAtLimit({ limitSignalSent: true }))

/** `tl check` over `harness` whose command times out. */
export const checkTimedOut = (harness: Harness, again = false) =>
  checked(
    checkContextOf(harness, Option.some(gateChecks), {
      runEntry: stopsAtLimit,
    }),
    again,
  )

/** The encoder of the checks as `status` prints them. */
const encodeChecks = Schema.encodeUnknownResult(
  Schema.toCodecJson(SessionChecks),
)

/** The open session's checks `status` over `harness` shows, encoded. */
export const shownChecksOf = (harness: Harness) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(harness.status)
    const session = yield* Effect.fromOption(
      openSessionOf(observed.report.state),
    )
    const checks = yield* Effect.fromOption(
      Option.fromNullishOr(session.checks),
    )
    return yield* Effect.fromResult(encodeChecks(checks))
  })
