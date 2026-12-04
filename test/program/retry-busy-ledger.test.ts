// `retry` over a scripted restorer: the hold is reported before a busy ledger
// or a failing worktree check.
// Split from retry.test.ts; its full header is in retry-held-refusals.test.ts.
import { describe, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { CloseKinds } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { RetryHeld } from "../../src/program/session-errors.ts"
import { closeSession } from "../../src/program/session.ts"
import { openSession } from "../../src/program/session-open.ts"
import { LedgerBusy } from "../../src/domain/ledger.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, tranche } from "./session-steps.ts"
import {
  retried,
  endedImplement,
  incompleteRestore,
  heldAmong,
} from "./retry-fixtures.ts"

/**
 * The harness's context with every fallible observation failing: the
 * ledger always busy and the worktree check unable to run (owner finding
 * F1). The hold, decided from the log alone, must be reported first.
 */
const failingObservations = (harness: Harness) => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    ledger: { transact: () => Effect.fail(new LedgerBusy()) },
    checkWorktree: () =>
      Effect.fail(
        new GitCommandFailed({
          args: ["rev-parse", "HEAD"],
          exitCode: Option.some(gitFatal),
          stderr: "injected",
        }),
      ),
  },
})

/** The exit code git gives a fatal error. */
const gitFatal = 128

/**
 * While a retry is held, a busy ledger or a worktree check that cannot
 * run does not hide the hold (owner finding F1): every launch, `session
 * open` and each close the hold refuses is refused with `RestoreHeld`
 * before it settles or checks the worktree. A command that settled or
 * checked first fails here with `LedgerBusy` or `GitCommandFailed`.
 */
const holdBeforeObservations = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(RetryHeld))
    const failing = failingObservations(harness)
    yield* heldAmong(harness, implement(failing, { waive: false }))
    yield* heldAmong(harness, review(failing, { waive: false, attest: true }))
    yield* heldAmong(
      harness,
      correct(failing, {
        findingsFile: `${harness.dir}/findings.md`,
        waive: false,
        attest: true,
      }),
    )
    yield* heldAmong(
      harness,
      openSession(failing, { tranche, taskFile: harness.taskFile }),
    )
    yield* heldAmong(
      harness,
      closeFinished(failing, { note: "", attest: true }),
    )
    yield* heldAmong(
      harness,
      closeSession(failing, { how: CloseKinds.Abandoned, note: "" }),
    )
    yield* heldAmong(
      harness,
      closeSession(failing, { how: CloseKinds.Unconverged, note: "" }),
    )
  })

describe("retry over a scripted restorer", () => {
  it.effect(
    "the hold is reported before a busy ledger or a worktree check that " +
      "cannot run",
    () => withHarness({}, holdBeforeObservations),
  )
})
