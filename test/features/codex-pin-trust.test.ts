// Dogfood-29 ruling 3: one pure function decides a Codex pin's trust
// against one profile's verified version, given as a parameter: the
// production literal and a different one (`codex-cli 9.9.9`), since today
// both profiles' literals are equal. Verified when the configured pin
// equals it, also when an entry names it; accepted, with the matched
// entry's note, when an entry's version equals the pin exactly, the second
// of two entries included; unverified otherwise: no Codex pin, a pin that
// differs from an entry in letter case, a later patch or a pre-release of
// an accepted version. The refusal it gives is `CodexPinUnverified`, its
// fields unchanged. Counterexamples: a match by prefix or ignoring case;
// only the first entry consulted; the first entry's note returned;
// accepted ranked above verified; one profile's literal hard-coded.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import type {
  AcceptedPin,
  CodexPinSettings,
} from "../../src/domain/client-pins.ts"
import { Clients } from "../../src/domain/clients.ts"
import * as editing from "../../src/domain/codex-editing-profile.ts"
import {
  CodexPinUnverified,
  PinAccepted,
  PinUnverified,
  PinVerified,
  verifiedReviewProfile,
} from "../../src/domain/profiles.ts"
import {
  codexPinTrust,
  noCodexPin,
  requireTrustedEditingPin,
  requireTrustedReviewPin,
} from "../../src/features/codex-home.ts"
import { reviewerPinRefusals } from "../../src/features/next-phases.ts"

/** The production literal both profiles carry today. */
const production = verifiedReviewProfile.codexVersion

/** A verified version no profile carries, so no literal can stand in. */
const other = "codex-cli 9.9.9"

/** An accepted entry for `version` with `note`. */
const entry = (version: string, note: string): AcceptedPin => ({
  client: Clients.Codex,
  version,
  note,
})

/** Claude's pin, which no Codex trust reads. */
const claudePin = "2.1.328 (Claude Code)"

/** The verified model, which the settings configure (dogfood-31). */
const models = { [Clients.Codex]: verifiedReviewProfile.model }

/** The verified pair of `version` with the verified model (dogfood-31). */
const pair = (version: string) => ({
  codexVersion: version,
  model: verifiedReviewProfile.model,
})

/** Settings with the Codex pin `codex` and the entries `accepted`. */
const settings = (
  codex: string,
  accepted: ReadonlyArray<AcceptedPin>,
): CodexPinSettings => ({
  pins: { [Clients.Claude]: claudePin, [Clients.Codex]: codex },
  acceptedPins: accepted,
  models,
})

/** Settings with no Codex pin and the entries `accepted`. */
const unpinned = (accepted: ReadonlyArray<AcceptedPin>): CodexPinSettings => ({
  pins: { [Clients.Claude]: claudePin },
  acceptedPins: accepted,
  models,
})

const first = entry("codex-cli 0.174.0", "First: E1 and E2, probe-0174.md.")
const second = entry("codex-cli 0.175.0", "Second: E1 and E2, probe-0175.md.")

describe("codexPinTrust (ruling 3)", () => {
  it("is verified when the pin equals the given verified version", () => {
    for (const verified of [production, other]) {
      expect(codexPinTrust(settings(verified, []), pair(verified))).toEqual(
        new PinVerified(),
      )
    }
    expect(production).toBe(editing.verifiedEditingProfile.codexVersion)
  })
  it("is verified, not accepted, when an entry also names that version", () => {
    for (const verified of [production, other]) {
      const named = [entry(verified, "Named too.")]
      expect(codexPinTrust(settings(verified, named), pair(verified))).toEqual(
        new PinVerified(),
      )
    }
  })
  it("reads the verified version from its parameter alone", () => {
    expect(codexPinTrust(settings(production, []), pair(other))).toEqual(
      new PinUnverified(),
    )
    expect(codexPinTrust(settings(other, []), pair(production))).toEqual(
      new PinUnverified(),
    )
  })
  it("is accepted with the matched entry's note", () => {
    const both = [first, second]
    for (const verified of [production, other]) {
      const onFirst = codexPinTrust(
        settings(first.version, both),
        pair(verified),
      )
      expect(onFirst).toEqual(new PinAccepted({ note: first.note }))
      const onSecond = codexPinTrust(
        settings(second.version, both),
        pair(verified),
      )
      expect(onSecond).toEqual(new PinAccepted({ note: second.note }))
    }
  })
  it("is unverified with no Codex pin, even beside entries", () => {
    const placeholder = entry(noCodexPin, "Placeholder.")
    for (const accepted of [[], [first], [placeholder]]) {
      expect(codexPinTrust(unpinned(accepted), pair(production))).toEqual(
        new PinUnverified(),
      )
    }
  })
  it("is unverified for a pin that is not exactly an entry", () => {
    for (const configured of [
      "CODEX-CLI 0.174.0",
      "Codex-cli 0.174.0",
      "codex-cli 0.174.1",
      "codex-cli 0.174.0-rc.1",
      "codex-cli 0.174",
      "codex-cli 0.174.0 ",
      "codex-cli 0.17",
    ]) {
      const given = settings(configured, [first, second])
      expect(codexPinTrust(given, pair(production))).toEqual(
        new PinUnverified(),
      )
    }
  })
})

describe("the Codex reviewer's pin step under acceptance (ruling 4)", () => {
  it("passes an accepted pin and refuses one no entry names", () => {
    expect(reviewerPinRefusals(settings(first.version, [first]))).toEqual([])
    expect(reviewerPinRefusals(settings(first.version, [second]))).toEqual([
      "CodexPinUnverified",
    ])
    expect(reviewerPinRefusals(unpinned([first]))).toEqual([
      "CodexPinUnverified",
    ])
  })
})

describe("the trusted pin checks (ruling 3)", () => {
  it("pass a verified or accepted pin for both profiles", () => {
    for (const check of [requireTrustedReviewPin, requireTrustedEditingPin]) {
      expect(check(settings(production, []))).toEqual(Result.void)
      expect(check(settings(first.version, [first]))).toEqual(Result.void)
    }
  })
  it("refuse any other pin with CodexPinUnverified, fields unchanged", () => {
    const verified = production
    const offEntry = { configured: first.version, verified }
    const none = { configured: noCodexPin, verified }
    for (const check of [requireTrustedReviewPin, requireTrustedEditingPin]) {
      const refused = check(settings(first.version, [second]))
      expect(refused).toEqual(Result.fail(new CodexPinUnverified(offEntry)))
      const bare = check(unpinned([first]))
      expect(bare).toEqual(Result.fail(new CodexPinUnverified(none)))
    }
  })
})
