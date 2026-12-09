// A Codex failure event read as evidence (dogfood-31 ruling 6; review
// mxfj0i23 F2): what kind of failure it is and what its message says.
// Features decides, from these in stream order, which failure ended the
// run; no wire tag or message text leaves Format.
import { Option, String } from "effect"
import type { CodexFailure } from "../domain/codex-failure.ts"
import {
  type CodexEvent,
  CodexEventTypes,
  failureMessageOf,
  reportsFailedTurn,
} from "./codex.ts"

/**
 * The words of Codex 0.170.0's and 0.174.0's message for a model the login
 * does not offer, in its `error` and `turn.failed` (dogfood-31 ruling 9;
 * research/live/model-refused-2026-12-09.md).
 */
const modelRefusedWords = "model is not supported when using Codex with"

/**
 * An outcome-bearing Codex event as a failure: a `turn.failed` or an
 * `error`, whether it carries a message (an `error`'s `message`, a
 * `turn.failed`'s `error.message`, not blank: an empty or blank message
 * names no cause, as a missing one does; review mxfjxt04 F1), and whether
 * that message holds the words "model is not supported when using Codex
 * with"; none for any other event (`turn.completed`, `thread.started`,
 * `turn.started`). An item, such as the "Model metadata ... not found"
 * `error` item or the model's prose, is never an outcome-bearing event, so
 * it is never read.
 */
export const codexFailureOf = (
  event: CodexEvent,
): Option.Option<CodexFailure> =>
  Option.map(Option.liftPredicate(reportsFailure)(event), (failure) => {
    const message = failureMessageOf(failure)
    return {
      endsTurn: reportsFailedTurn(failure),
      carriesMessage: Option.exists(message, (text) =>
        String.isNonEmpty(String.trim(text)),
      ),
      modelRefused: Option.exists(message, String.includes(modelRefusedWords)),
    }
  })

/**
 * Whether an event is a failure: a `turn.failed` or an `error`, never a
 * lifecycle event such as `thread.started` or `turn.started` (review
 * mxfjma5g F1), which would otherwise read as an `error` without a message.
 */
const reportsFailure = (event: CodexEvent): boolean =>
  reportsFailedTurn(event) || event.type === CodexEventTypes.Error
