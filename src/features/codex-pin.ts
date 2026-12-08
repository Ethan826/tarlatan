// Whether the configured Codex pin may launch a profile (dogfood-9 owner
// ruling 1; Codex editing design, "The pin"; dogfood-29 rulings 3 and 4):
// the review profile's for `review` and the task review, the editing
// profile's for a Codex `implement` or `correct`. A pin is verified when it
// is the profile's verified version, accepted when it equals an
// `acceptedPins` entry exactly, and refused otherwise. A configuration
// with no Codex pin is neither (client-pins.ts).
import { Array as Arr, Boolean as Bool, Match, Option, Result } from "effect"
import {
  type AcceptedPin,
  type CodexPinSettings,
  pinOf,
} from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { verifiedEditingProfile } from "../domain/codex-editing-profile.ts"
import {
  CodexPinUnverified,
  PinAccepted,
  type PinTrust,
  PinUnverified,
  PinVerified,
  verifiedReviewProfile,
} from "../domain/profiles.ts"

/**
 * How {@link CodexPinUnverified} names a configuration with no Codex pin
 * (client-pins.ts), which no profile was verified on and no entry can
 * name (the accepted versions' pattern, dogfood-29 ruling 2).
 */
export const noCodexPin = "(no Codex pin configured)"

/**
 * Passes when the configured Codex pin `configured` is the version the
 * review profile was verified on; otherwise, a missing pin included, fails
 * with {@link CodexPinUnverified} naming both (dogfood-9 owner ruling 1).
 * The verified-only comparison; the commands use
 * {@link requireTrustedReviewPin}.
 */
export const requireVerifiedPin = (
  configured: string,
): Result.Result<void, CodexPinUnverified> =>
  requireVersion(configured, verifiedReviewProfile.codexVersion)

/**
 * Passes when the configured Codex pin `configured` is the version Codex's
 * editing profile was verified on (`verifiedEditingProfile`; Codex editing
 * design, "The pin"); otherwise, a missing pin included, fails with
 * {@link CodexPinUnverified}. The verified-only comparison; the commands
 * use {@link requireTrustedEditingPin}.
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

/**
 * The trust of the Codex pin in `settings` against one profile's verified
 * version `verified` (dogfood-29 ruling 3): {@link PinVerified} when the
 * pin equals it, whatever the entries say; else {@link PinAccepted} with
 * the note of the first entry whose version equals the pin exactly, case
 * included; else {@link PinUnverified}. A missing pin is
 * {@link PinUnverified} whatever the entries say, an entry naming
 * {@link noCodexPin} included: the decision does not rely on the decoder
 * refusing such an entry (dogfood-29 R1). Only the Codex pin is read, so
 * Claude's pin is never judged here.
 */
export const codexPinTrust = (
  settings: CodexPinSettings,
  verified: string,
): PinTrust =>
  Option.match(pinOf(settings.pins, Clients.Codex), {
    onNone: (): PinTrust => new PinUnverified(),
    onSome: (configured) =>
      Bool.match(configured === verified, {
        onTrue: (): PinTrust => new PinVerified(),
        onFalse: () => acceptedTrust(settings.acceptedPins, configured),
      }),
  })

/**
 * Passes unless the Codex pin in `settings` is unverified against
 * `verified` ({@link codexPinTrust}); then fails with
 * {@link CodexPinUnverified} naming the configured pin and `verified`, as
 * before acceptance (dogfood-29 ruling 3).
 */
export const requireTrustedPin = (
  settings: CodexPinSettings,
  verified: string,
): Result.Result<void, CodexPinUnverified> => {
  const configured = configuredCodexPin(pinOf(settings.pins, Clients.Codex))
  return Match.valueTags(codexPinTrust(settings, verified), {
    PinVerified: () => Result.void,
    PinAccepted: () => Result.void,
    PinUnverified: () =>
      Result.fail(new CodexPinUnverified({ configured, verified })),
  })
}

/**
 * {@link requireTrustedPin} against the review profile's verified version:
 * the check of `review` with Codex and of the task review, before and
 * under its lock (dogfood-29 ruling 4).
 */
export const requireTrustedReviewPin = (
  settings: CodexPinSettings,
): Result.Result<void, CodexPinUnverified> =>
  requireTrustedPin(settings, verifiedReviewProfile.codexVersion)

/**
 * {@link requireTrustedPin} against the editing profile's verified
 * version: the check of a Codex `implement` or `correct`, before anything
 * is staged (dogfood-29 ruling 4).
 */
export const requireTrustedEditingPin = (
  settings: CodexPinSettings,
): Result.Result<void, CodexPinUnverified> =>
  requireTrustedPin(settings, verifiedEditingProfile.codexVersion)

/** Passes when `configured` is `verified`, else the refusal naming both. */
const requireVersion = (
  configured: string,
  verified: string,
): Result.Result<void, CodexPinUnverified> =>
  Bool.match(configured === verified, {
    onTrue: () => Result.void,
    onFalse: () =>
      Result.fail(new CodexPinUnverified({ configured, verified })),
  })

/**
 * {@link PinAccepted} with the note of the first of `entries` whose version
 * is `configured` exactly; {@link PinUnverified} when none is.
 */
const acceptedTrust = (
  entries: ReadonlyArray<AcceptedPin>,
  configured: string,
): PinTrust =>
  Option.match(
    Arr.findFirst(entries, (entry) => entry.version === configured),
    {
      onNone: (): PinTrust => new PinUnverified(),
      onSome: (entry): PinTrust => new PinAccepted({ note: entry.note }),
    },
  )
