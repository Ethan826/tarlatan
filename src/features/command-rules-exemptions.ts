// Which held restore requests a command may still run under (dogfood-8b
// owner ruling 5): the exemptions from a hold, apart from the rules that
// use them.
import { Match, Schema } from "effect"
import { BackUpRequested, RetryRequested } from "../domain/events.ts"
import {
  CloseKinds,
  type SessionClose,
  type SessionCommand,
} from "../domain/session.ts"
import {
  type BackUp,
  type BackUpTarget,
  BackUpToAttempt,
  BackUpToOpen,
} from "../domain/session-commands.ts"
import type { RestoreRequest } from "../domain/session-state.ts"

/**
 * Whether two back-up targets are the same: both the open, or the same attempt.
 */
export const sameTarget = (one: BackUpTarget, other: BackUpTarget): boolean =>
  Match.valueTags(one, {
    BackUpToOpen: () => Schema.is(BackUpToOpen)(other),
    BackUpToAttempt: (to) =>
      Schema.is(BackUpToAttempt)(other) && other.opId === to.opId,
  })

/** Accepts no held request. */
export const noRequest = (): boolean => false

/**
 * The held requests `command` may still run under (dogfood-8b owner
 * ruling 5): any for `status`; a retry's for `retry` and
 * `close --interrupted`; a back-up's for `close --abandoned`, and for
 * `back-up` only one with the same target and `keepCount` (dogfood-8c
 * owner ruling 7); none for every other command.
 */
export const holdExemption = (
  command: SessionCommand,
): ((request: RestoreRequest) => boolean) =>
  Match.value(command).pipe(
    Match.tag("Status", () => anyRequest),
    Match.tag("Retry", () => isRetryRequest),
    Match.tag("BackUp", sameBackUp),
    Match.tag("SessionClose", (close) => closeExemption(close)),
    Match.orElse(() => noRequest),
  )

/**
 * The held request a rerun of `backUp` may run under (dogfood-8c owner
 * ruling 7): a back-up's with the same target and `keepCount`; its note is
 * neither compared nor recorded.
 */
const sameBackUp =
  (backUp: BackUp) =>
  (request: RestoreRequest): boolean =>
    Schema.is(BackUpRequested)(request) &&
    sameTarget(request.target, backUp.target) &&
    request.keepCount === backUp.keepCount

/** Whether a held request is a retry's. */
const isRetryRequest = (request: RestoreRequest): boolean =>
  Schema.is(RetryRequested)(request)

/** Whether a held request is a back-up's. */
const isBackUpRequest = (request: RestoreRequest): boolean =>
  Schema.is(BackUpRequested)(request)

/** Accepts every held request: `status` is never held. */
const anyRequest = (): boolean => true

/**
 * The held request a close may run under: a retry's for `--interrupted`, a
 * back-up's for `--abandoned`.
 */
const closeExemption = (
  close: SessionClose,
): ((request: RestoreRequest) => boolean) =>
  Match.value(close.how).pipe(
    Match.when(CloseKinds.Interrupted, () => isRetryRequest),
    Match.when(CloseKinds.Abandoned, () => isBackUpRequest),
    Match.orElse(() => noRequest),
  )
