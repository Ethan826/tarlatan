// What `status` shows of the reviewer (dogfood-9 owner rulings 1 and 9):
// whether the configured Codex pin is the version the review profile was
// verified on, and, for each review of the open session, its rollout as
// batch F recorded it: recorded, with the copy's path and digest checked
// like a report's files; missing, with the reason; or not recorded, for a
// review before dogfood-9 or one that stopped before batch F. Reads only.
import { Array as Arr, Effect, Match, Option, Schema } from "effect"
import {
  type CodexPinSettings,
  pinOf,
  type VerifiedCodexPair,
} from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { verifiedEditingProfile } from "../domain/codex-editing-profile.ts"
import { codexPinTrust, configuredCodexPin } from "../features/codex-home.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import { OpId } from "../domain/ids.ts"
import { PinTrust, verifiedReviewProfile } from "../domain/profiles.ts"
import { Sha256 } from "../domain/session.ts"
import type { OpenSession } from "../domain/session-state.ts"
import {
  type ReviewRollout,
  reviewRollouts,
  type RolloutEvent,
} from "../features/review-rollout.ts"
import { fileIntact, type RecordedDigests } from "./recorded-files.ts"

/**
 * The configured Codex pin and `model` beside the version and
 * `verifiedModel` the profile was verified on (dogfood-31 ruling 5),
 * whether the pins are equal (`matches`, dogfood-9 owner ruling 1; it
 * reads no model), and the pair's `trust` (dogfood-29 ruling 5):
 * verified, accepted with the owner's note, or unverified. `matches`
 * depends on version equality alone: true exactly when the configured
 * version is the verified one, whatever the model and the trust, so an
 * accepted pair at another version has it false, and an accepted pair at
 * the verified version with another model has it true beside
 * `PinAccepted`. `trust` says whether the command will refuse with
 * `CodexPinUnverified`.
 */
export const ReviewProfileStatus = Schema.Struct({
  configured: Schema.String,
  model: Schema.String,
  verified: Schema.String,
  verifiedModel: Schema.String,
  matches: Schema.Boolean,
  trust: PinTrust,
})
/** The review profile's pin check; see {@link ReviewProfileStatus}. */
export type ReviewProfileStatus = typeof ReviewProfileStatus.Type

/**
 * The review's rollout was recorded: the copy at `rolloutPath` with
 * SHA-256 `rolloutSha256`, and whether the copy still reads with that
 * digest (`intact`), as a report's files are checked.
 */
export class RolloutOnRecord extends Schema.TaggedClass<RolloutOnRecord>()(
  "RolloutOnRecord",
  {
    rolloutPath: Schema.String,
    rolloutSha256: Sha256,
    intact: Schema.Boolean,
  },
) {}
/** One review's rollout in a status report; see {@link ReviewRolloutStatus}. */
export type ReviewRolloutStatus = typeof ReviewRolloutStatus.Type

const rolloutMissingOnRecordClass = Schema.TaggedClass<RolloutMissingOnRecord>()

/** The review recorded its rollout as missing, with the reason. */
export class RolloutMissingOnRecord extends rolloutMissingOnRecordClass(
  "RolloutMissingOnRecord",
  {
    reason: Schema.String,
  },
) {}

const rolloutNotRecordedClass = Schema.TaggedClass<RolloutNotRecorded>()

/**
 * The review recorded no rollout event: it ran before dogfood-9, it
 * stopped before batch F, or it was a Claude review, which records none
 * (dogfood-23 owner ruling 10).
 */
export class RolloutNotRecorded extends rolloutNotRecordedClass(
  "RolloutNotRecorded",
  {},
) {}

/** One review of the open session and its rollout as status shows it. */
export const ReviewRolloutStatus = Schema.Struct({
  opId: OpId,
  rollout: Schema.Union([
    RolloutOnRecord,
    RolloutMissingOnRecord,
    RolloutNotRecorded,
  ]),
})

/** The review profile's pin check against the configured `settings`. */
export const reviewProfileStatus = (
  settings: CodexPinSettings,
): ReviewProfileStatus => profileStatus(settings, verifiedReviewProfile)

/**
 * Codex's editing profile's pin check against the configured `settings`
 * (Codex editing design, "The pin"): a Codex `implement` or `correct` is
 * refused when the pin's trust is unverified. A missing Codex pin reads as
 * `noCodexPin`.
 */
export const editingProfileStatus = (
  settings: CodexPinSettings,
): ReviewProfileStatus => profileStatus(settings, verifiedEditingProfile)

/**
 * The configured Codex pin and model beside `verified`'s, whether the pins
 * are equal, and the pair's trust as the commands judge it
 * (`codexPinTrust`).
 */
const profileStatus = (
  settings: CodexPinSettings,
  verified: VerifiedCodexPair,
): ReviewProfileStatus => {
  const configured = configuredCodexPin(pinOf(settings.pins, Clients.Codex))
  return {
    configured,
    model: settings.models[Clients.Codex],
    verified: verified.codexVersion,
    verifiedModel: verified.model,
    matches: configured === verified.codexVersion,
    trust: codexPinTrust(settings, verified),
  }
}

/**
 * Each review of the open session `session` with its rollout, in log
 * order, a recorded copy checked against its digest; none with no
 * session open. Never fails.
 */
export const reviewRolloutStatuses = (
  digests: RecordedDigests,
  session: Option.Option<OpenSession>,
  events: ReadonlyArray<ProjectEvent>,
): Effect.Effect<ReadonlyArray<ReviewRolloutStatus>> =>
  Option.match(session, {
    onNone: () => Effect.succeed(Arr.empty()),
    onSome: (open) =>
      Effect.forEach(reviewRollouts(open, events), statusOf(digests)),
  })

/** One review's rollout as status shows it. */
const statusOf =
  (digests: RecordedDigests) =>
  (review: ReviewRollout): Effect.Effect<ReviewRolloutStatus> =>
    Effect.map(rolloutOf(digests, review.recorded), (rollout) => ({
      opId: review.opId,
      rollout,
    }))

/** The rollout event recorded for one review, if any, as status shows it. */
const rolloutOf = (
  digests: RecordedDigests,
  recorded: Option.Option<RolloutEvent>,
): Effect.Effect<ReviewRolloutStatus["rollout"]> =>
  Option.match(recorded, {
    onNone: () => Effect.succeed(new RolloutNotRecorded()),
    onSome: recordedStatus(digests),
  })

/**
 * A recorded rollout event as status shows it, the copy's digest checked by
 * `digests`.
 */
const recordedStatus =
  (digests: RecordedDigests) =>
  (
    event: RolloutEvent,
  ): Effect.Effect<RolloutOnRecord | RolloutMissingOnRecord> =>
    Match.valueTags(event, {
      ReviewRolloutRecorded: (recorded) =>
        Effect.map(
          fileIntact(digests, recorded.rolloutPath, recorded.rolloutSha256),
          (intact) =>
            new RolloutOnRecord({
              rolloutPath: recorded.rolloutPath,
              rolloutSha256: recorded.rolloutSha256,
              intact,
            }),
        ),
      ReviewRolloutMissing: (missing) =>
        Effect.succeed(new RolloutMissingOnRecord({ reason: missing.reason })),
    })
