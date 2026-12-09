// Whether the configured Codex pin may launch a profile (dogfood-9 owner
// ruling 1; Codex editing design, "The pin"; dogfood-29 rulings 3 and 4):
// the review profile's for `review` and the task review, the editing
// profile's for a Codex `implement` or `correct`. Since dogfood-31 the
// configured pin and `models.codex` are judged as a pair: verified when
// they are the profile's verified version and model, accepted when an
// `acceptedPins` entry names that version exactly with that model (an
// entry without one meaning the verified model), and refused otherwise. A
// configuration with no Codex pin is neither (client-pins.ts).
import { Array as Arr, Boolean as Bool, Match, Option, Result } from "effect"
import {
  type AcceptedPin,
  type CodexPinSettings,
  pinOf,
  type VerifiedCodexPair,
} from "../domain/client-pins.ts"
import { Clients } from "../domain/clients.ts"
import { entryModel } from "../domain/codex-model.ts"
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
 * The trust of the configured (Codex pin, model) pair in `settings`
 * against one profile's verified pair `verified` (dogfood-29 ruling 3;
 * dogfood-31 ruling 2): {@link PinVerified} when the pin equals its
 * version and the model its model, whatever the entries say; else
 * {@link PinAccepted} with the note of the first entry whose version
 * equals the pin exactly, case included, and whose model equals the
 * configured model, an entry without `model` standing for `verified`'s
 * model; else {@link PinUnverified}. A missing pin is
 * {@link PinUnverified} whatever the entries say, an entry naming
 * {@link noCodexPin} included: the decision does not rely on the decoder
 * refusing such an entry (dogfood-29 R1). Only the Codex pin and model
 * are read, so Claude is never judged here.
 */
export const codexPinTrust = (
  settings: CodexPinSettings,
  verified: VerifiedCodexPair,
): PinTrust =>
  Option.match(pinOf(settings.pins, Clients.Codex), {
    onNone: (): PinTrust => new PinUnverified(),
    onSome: (configured) =>
      configuredPairTrust(settings, verified, {
        codexVersion: configured,
        model: settings.models[Clients.Codex],
      }),
  })

/**
 * Passes unless the configured pair in `settings` is unverified against
 * `verified` ({@link codexPinTrust}); then fails with
 * {@link CodexPinUnverified} naming the configured pin and `verified`'s
 * version, its fields as before (dogfood-29 ruling 3; dogfood-31 ruling
 * 2: it gains no model).
 */
export const requireTrustedPin = (
  settings: CodexPinSettings,
  verified: VerifiedCodexPair,
): Result.Result<void, CodexPinUnverified> => {
  const configured = configuredCodexPin(pinOf(settings.pins, Clients.Codex))
  const refusal = new CodexPinUnverified({
    configured,
    verified: verified.codexVersion,
  })
  return Match.valueTags(codexPinTrust(settings, verified), {
    PinVerified: () => Result.void,
    PinAccepted: () => Result.void,
    PinUnverified: () => Result.fail(refusal),
  })
}

/**
 * {@link requireTrustedPin} against the review profile's verified pair:
 * the check of `review` with Codex and of the task review, before and
 * under its lock (dogfood-29 ruling 4).
 */
export const requireTrustedReviewPin = (
  settings: CodexPinSettings,
): Result.Result<void, CodexPinUnverified> =>
  requireTrustedPin(settings, verifiedReviewProfile)

/**
 * {@link requireTrustedPin} against the editing profile's verified pair:
 * the check of a Codex `implement` or `correct`, before anything is
 * staged (dogfood-29 ruling 4).
 */
export const requireTrustedEditingPin = (
  settings: CodexPinSettings,
): Result.Result<void, CodexPinUnverified> =>
  requireTrustedPin(settings, verifiedEditingProfile)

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
 * The trust of the pair `configured`: verified when it is `verified`
 * exactly, version and model, ranked before any entry; else as the
 * entries accept it.
 */
const configuredPairTrust = (
  settings: CodexPinSettings,
  verified: VerifiedCodexPair,
  configured: VerifiedCodexPair,
): PinTrust =>
  Bool.match(
    configured.codexVersion === verified.codexVersion &&
      configured.model === verified.model,
    {
      onTrue: (): PinTrust => new PinVerified(),
      onFalse: () =>
        acceptedTrust(settings.acceptedPins, configured, verified.model),
    },
  )

/**
 * {@link PinAccepted} with the note of the first of `entries` whose version
 * is `configured`'s exactly and whose model, `verifiedModel` when it names
 * none (`entryModel`), is `configured`'s; {@link PinUnverified} when none
 * is.
 */
const acceptedTrust = (
  entries: ReadonlyArray<AcceptedPin>,
  configured: VerifiedCodexPair,
  verifiedModel: string,
): PinTrust => {
  const acceptsPair = (entry: AcceptedPin) =>
    entry.version === configured.codexVersion &&
    entryModel(entry, verifiedModel) === configured.model
  return Option.match(Arr.findFirst(entries, acceptsPair), {
    onNone: (): PinTrust => new PinUnverified(),
    onSome: (entry): PinTrust => new PinAccepted({ note: entry.note }),
  })
}
