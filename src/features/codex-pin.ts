// Whether the configured Codex pin is the version a profile was verified
// on (dogfood-9 owner ruling 1; Codex editing design, "The pin"): the
// review profile's for `review` and the task review, the editing
// profile's for a Codex `implement` or `correct`. A configuration with no
// Codex pin matches neither (client-pins.ts).
import { type ClientPins, pinOf } from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { Option, Result } from "effect"
import { verifiedEditingProfile } from "../domain/codex-editing-profile.ts"
import {
  CodexPinUnverified,
  verifiedReviewProfile,
} from "../domain/profiles.ts"

/**
 * How {@link CodexPinUnverified} names a configuration with no Codex pin
 * (client-pins.ts), which no profile was verified on.
 */
export const noCodexPin = "(no Codex pin configured)"

/**
 * Passes when the configured Codex pin `configured` is the version the
 * review profile was verified on; otherwise, a missing pin included, fails
 * with {@link CodexPinUnverified} naming both (dogfood-9 owner ruling 1).
 */
export const requireVerifiedPin = (
  configured: string,
): Result.Result<void, CodexPinUnverified> =>
  requireVersion(configured, verifiedReviewProfile.codexVersion)

/**
 * Passes when the configured Codex pin `configured` is the version Codex's
 * editing profile was verified on (`verifiedEditingProfile`; Codex editing
 * design, "The pin"); otherwise, a missing pin included, fails with
 * {@link CodexPinUnverified}, so a Codex `implement` or `correct` is
 * refused before anything is staged.
 */
export const requireVerifiedEditingPin = (
  configured: string,
): Result.Result<void, CodexPinUnverified> =>
  requireVersion(configured, verifiedEditingProfile.codexVersion)

/**
 * The configured Codex pin as the verification reads it:
 * {@link noCodexPin} when there is none, which matches no verified version.
 */
export const configuredCodexPin = (configured: Option.Option<string>): string =>
  Option.getOrElse(configured, () => noCodexPin)

/** Passes when `configured` is `verified`, else the refusal naming both. */
const requireVersion = (
  configured: string,
  verified: string,
): Result.Result<void, CodexPinUnverified> =>
  configured === verified
    ? Result.void
    : Result.fail(new CodexPinUnverified({ configured, verified }))

/**
 * {@link requireVerifiedPin} of the Codex pin in `pins`, a missing one
 * refused (client-pins.ts).
 */
export const requireVerifiedPinIn = (
  pins: ClientPins,
): Result.Result<void, CodexPinUnverified> =>
  requireVerifiedPin(configuredCodexPin(pinOf(pins, Clients.Codex)))

/**
 * {@link requireVerifiedEditingPin} of the Codex pin in `pins`, a missing
 * one refused.
 */
export const requireVerifiedEditingPinIn = (
  pins: ClientPins,
): Result.Result<void, CodexPinUnverified> =>
  requireVerifiedEditingPin(configuredCodexPin(pinOf(pins, Clients.Codex)))
