// Dogfood-31 rulings 2 and 3: the trust of the configured (`pins.codex`,
// `models.codex`) pair against a profile's verified (version, model),
// given as a parameter, with the verified model varied independently of
// the version. The verified pair is `PinVerified`, also when an entry
// names it; an accepted pair gives the note of the entry with that version
// and that model, the second of two entries for one version included; an
// entry without `model` stands for the verified model only; an accepted
// version with another model, and the verified version with another
// model, are `PinUnverified` unless an entry names that pair.
// Counterexamples: the model ignored; a hard-coded model; an entry
// without `model` accepting any model; acceptance ranked above
// verification; the first entry for a version consulted only.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import type {
  AcceptedPin,
  CodexPinSettings,
  VerifiedCodexPair,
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
  requireTrustedEditingPin,
  requireTrustedPin,
  requireTrustedReviewPin,
} from "../../src/features/codex-home.ts"
import { reviewerPinRefusals } from "../../src/features/next-phases.ts"

/** The production verified pair, and pairs no profile carries. */
const production: VerifiedCodexPair = verifiedReviewProfile
const otherModel: VerifiedCodexPair = {
  codexVersion: production.codexVersion,
  model: "gpt-9-verified",
}
const otherVersion: VerifiedCodexPair = {
  codexVersion: "codex-cli 9.9.9",
  model: production.model,
}
const otherBoth: VerifiedCodexPair = {
  codexVersion: "codex-cli 9.9.9",
  model: "gpt-9-verified",
}

/** Every verified pair the trust is judged against. */
const verifiedPairs = [production, otherModel, otherVersion, otherBoth]

/** The model the work machine's login offers. */
const offered = "gpt-6-sol"

/** The version accepted in these tests. */
const acceptedVersion = "codex-cli 0.174.0"

/** An accepted entry, with `model` when given. */
const entry = (version: string, note: string, model?: string): AcceptedPin =>
  model === undefined
    ? { client: Clients.Codex, version, note }
    : { client: Clients.Codex, version, note, model }

/** Claude's pin, which no Codex trust reads. */
const claudePin = "2.1.328 (Claude Code)"

/** Settings with the pair (`version`, `model`) and `entries`. */
const settings = (
  version: string,
  model: string,
  entries: ReadonlyArray<AcceptedPin>,
): CodexPinSettings => ({
  pins: { [Clients.Claude]: claudePin, [Clients.Codex]: version },
  acceptedPins: entries,
  models: { [Clients.Codex]: model },
})

describe("the verified pair (ruling 2)", () => {
  it("is PinVerified when both equal the given pair", () => {
    for (const verified of verifiedPairs) {
      const given = settings(verified.codexVersion, verified.model, [])
      expect(codexPinTrust(given, verified)).toEqual(new PinVerified())
    }
  })
  it("is PinVerified, not accepted, when an entry names it too", () => {
    for (const verified of verifiedPairs) {
      const named = [
        entry(verified.codexVersion, "Named with a model.", verified.model),
        entry(verified.codexVersion, "Named without one."),
      ]
      const given = settings(verified.codexVersion, verified.model, named)
      expect(codexPinTrust(given, verified)).toEqual(new PinVerified())
    }
  })
  it("reads the verified model from its parameter alone", () => {
    const configured = settings(production.codexVersion, production.model, [])
    expect(codexPinTrust(configured, otherModel)).toEqual(new PinUnverified())
    const offModel = settings(otherModel.codexVersion, otherModel.model, [])
    expect(codexPinTrust(offModel, production)).toEqual(new PinUnverified())
  })
  it("refuses the verified version with another model", () => {
    for (const verified of verifiedPairs) {
      const given = settings(verified.codexVersion, offered, [])
      expect(codexPinTrust(given, verified)).toEqual(new PinUnverified())
    }
  })
})

describe("an accepted pair (ruling 2)", () => {
  it("gives the note of the entry with that version and model", () => {
    const entries = [
      entry(acceptedVersion, "Version only."),
      entry(acceptedVersion, "With gpt-6-sol.", offered),
      entry("codex-cli 0.175.0", "Later version.", offered),
    ]
    for (const verified of verifiedPairs) {
      const withOffered = settings(acceptedVersion, offered, entries)
      expect(codexPinTrust(withOffered, verified)).toEqual(
        new PinAccepted({ note: "With gpt-6-sol." }),
      )
      const later = settings("codex-cli 0.175.0", offered, entries)
      expect(codexPinTrust(later, verified)).toEqual(
        new PinAccepted({ note: "Later version." }),
      )
    }
  })
  it("reads the second of two entries for one version", () => {
    const entries = [
      entry(acceptedVersion, "First: gpt-5.", "gpt-5"),
      entry(acceptedVersion, "Second: gpt-6-sol.", offered),
    ]
    const given = settings(acceptedVersion, offered, entries)
    expect(codexPinTrust(given, production)).toEqual(
      new PinAccepted({ note: "Second: gpt-6-sol." }),
    )
  })
  it("takes an entry without a model for the verified model only", () => {
    const versionOnly = [entry(acceptedVersion, "Version only.")]
    for (const verified of verifiedPairs) {
      const withVerified = settings(
        acceptedVersion,
        verified.model,
        versionOnly,
      )
      expect(codexPinTrust(withVerified, verified)).toEqual(
        new PinAccepted({ note: "Version only." }),
      )
      const withOffered = settings(acceptedVersion, offered, versionOnly)
      expect(codexPinTrust(withOffered, verified)).toEqual(new PinUnverified())
    }
  })
  it("refuses an accepted version with a model no entry names", () => {
    const entries = [entry(acceptedVersion, "With gpt-6-sol.", offered)]
    for (const model of [production.model, "gpt-5", "GPT-6-SOL"]) {
      const given = settings(acceptedVersion, model, entries)
      expect(codexPinTrust(given, production)).toEqual(new PinUnverified())
    }
  })
  it("accepts the verified version with another model when named", () => {
    const named = [
      entry(production.codexVersion, "0.170.0 with gpt-6-sol.", offered),
    ]
    const given = settings(production.codexVersion, offered, named)
    expect(codexPinTrust(given, production)).toEqual(
      new PinAccepted({ note: "0.170.0 with gpt-6-sol." }),
    )
  })
  it("refuses a pair with no Codex pin, whatever the entries", () => {
    const given: CodexPinSettings = {
      pins: { [Clients.Claude]: claudePin },
      acceptedPins: [entry(acceptedVersion, "Any.", offered)],
      models: { [Clients.Codex]: offered },
    }
    expect(codexPinTrust(given, production)).toEqual(new PinUnverified())
  })
})

describe("the trusted checks judge the pair (rulings 2 and 3)", () => {
  it("pass an accepted pair for both profiles, refuse a bare version", () => {
    const pair = [entry(acceptedVersion, "With gpt-6-sol.", offered)]
    const versionOnly = [entry(acceptedVersion, "Version only.")]
    const refusal = new CodexPinUnverified({
      configured: acceptedVersion,
      verified: production.codexVersion,
    })
    for (const check of [requireTrustedReviewPin, requireTrustedEditingPin]) {
      expect(check(settings(acceptedVersion, offered, pair))).toEqual(
        Result.void,
      )
      expect(check(settings(acceptedVersion, offered, versionOnly))).toEqual(
        Result.fail(refusal),
      )
    }
    expect(editing.verifiedEditingProfile.model).toBe(production.model)
  })
  it("refuses the verified version with another model, naming the pin", () => {
    const refusal = new CodexPinUnverified({
      configured: otherModel.codexVersion,
      verified: otherModel.codexVersion,
    })
    const given = settings(production.codexVersion, production.model, [])
    expect(requireTrustedPin(given, otherModel)).toEqual(Result.fail(refusal))
  })
  it("gives next's pin step the same answer", () => {
    const pair = [entry(acceptedVersion, "With gpt-6-sol.", offered)]
    const versionOnly = [entry(acceptedVersion, "Version only.")]
    expect(
      reviewerPinRefusals(settings(acceptedVersion, offered, pair)),
    ).toEqual([])
    expect(
      reviewerPinRefusals(settings(acceptedVersion, offered, versionOnly)),
    ).toEqual(["CodexPinUnverified"])
    expect(
      reviewerPinRefusals(
        settings(production.codexVersion, offered, versionOnly),
      ),
    ).toEqual(["CodexPinUnverified"])
  })
})
