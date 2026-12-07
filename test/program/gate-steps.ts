// Shared steps of the gate and Claude reviewer Program tests (dogfood-23):
// `review` with the owner's flags, `close --finished --without-gate`, and
// reads of a launch's batch I and of the log.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Intended } from "../../src/domain/events.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review } from "../../src/domain/session.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import { review } from "../../src/program/review.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { type Harness } from "./session-harness-types.ts"

/** The reason every departure in these tests gives. */
export const departureReason = "Codex is near its window's end"

/** `review --client claude --scope since-last --reason <reason>`. */
export const claudeSinceLast = new Review({
  client: Option.some(Clients.Claude),
  scope: Option.some(ReviewScopes.SinceLast),
  reason: Option.some(departureReason),
})

/** `review --client claude --reason <reason>`: Claude on the whole tree. */
export const claudeWhole = new Review({
  client: Option.some(Clients.Claude),
  reason: Option.some(departureReason),
})

/**
 * Runs `review --waive --attest` with the flags of `command`, `script`
 * playing the reviewer.
 */
export const reviewedWith = (
  harness: Harness,
  command: Review,
  script: ClientScript,
) =>
  Effect.suspend(() => {
    harness.client.enqueue(script)
    return review(harness.context, { waive: true, attest: true, command })
  })

/** `review --waive --attest` with `command`'s flags and no script queued. */
export const reviewCommand = (harness: Harness, command: Review) =>
  review(harness.context, { waive: true, attest: true, command })

/** Runs `session close --finished --attest --without-gate --note <note>`. */
export const closedWithoutGate = (harness: Harness, note: string) =>
  closeFinished(harness.context, { note, attest: true, withoutGate: true })

/**
 * The trace entry of the last append that holds an `Intended`: the last
 * launch's batch I; undefined when none did.
 */
export const lastBatchI = (harness: Harness) =>
  Option.getOrUndefined(
    Arr.findLast(
      harness.trace,
      (entry) =>
        entry.kind === "log" && Arr.some(entry.items, Schema.is(Intended)),
    ),
  )
