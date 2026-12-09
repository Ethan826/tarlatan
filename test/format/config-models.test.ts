// Dogfood-31 rulings 1 and 2: the configuration's `models.codex`, and an
// `acceptedPins` entry's optional `model`, decoded as strictly as the rest
// of the file. `models` absent and `{}` are the verified model; a model is
// 1 to 100 ASCII letters, digits, `.`, `-` and `_`, starting with a letter
// or digit. Anything else refuses the file with `ConfigUndecodable` naming
// the field. Two entries are duplicates when their versions and their
// models are equal, an absent model counting as the verified one; two
// entries for one version with different models are allowed.
// Counterexamples: a model check that accepts spaces or non-ASCII;
// duplicates judged by version alone.
import { describe, expect, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { defaultCodexModel } from "../../src/domain/codex-model.ts"
import { verifiedReviewProfile } from "../../src/domain/profiles.ts"
import { ConfigUndecodable } from "../../src/format/tarlatan-config.ts"
import { decoded, file } from "./tarlatan-config-fixtures.ts"

/** The model the work machine's login offers. */
const offered = "gpt-6-sol"

/** The accepted version of these tests. */
const accepted = "codex-cli 0.174.0"

/** A valid entry for `version`, with `model` when given. */
const entry = (version: string, model?: unknown) => ({
  client: Clients.Codex,
  version,
  note: "E1 and E2 passed; probe-0174.md.",
  ...(model === undefined ? {} : { model }),
})

/** The decoded Codex model of a file holding `models`, or the reason. */
const modelOf = (models: unknown) =>
  Result.match(decoded(file({ models })), {
    onSuccess: (config): unknown => config.models[Clients.Codex],
    onFailure: (failure): unknown => ({ refused: failure.reason }),
  })

/** The reason a file is refused, or `decoded`. */
const reasonOf = (overrides: Record<string, unknown>): string =>
  Result.match(decoded(file(overrides)), {
    onSuccess: () => "decoded",
    onFailure: (failure) => failure.reason,
  })

/** Whether a file is refused with a `ConfigUndecodable`. */
const refusedFile = (overrides: Record<string, unknown>): boolean =>
  Result.match(decoded(file(overrides)), {
    onSuccess: () => false,
    onFailure: (failure) => Schema.is(ConfigUndecodable)(failure),
  })

/** The decoded `acceptedPins` of a file holding `entries`, or the reason. */
const entriesOf = (entries: unknown) =>
  Result.match(decoded(file({ acceptedPins: entries })), {
    onSuccess: (config): unknown => config.acceptedPins,
    onFailure: (failure): unknown => ({ refused: failure.reason }),
  })

/** Models the rule refuses, each a counterexample of its own. */
const malformedModels: ReadonlyArray<unknown> = [
  "",
  " ",
  "   ",
  "g".repeat(101),
  "gpt 6",
  " gpt-6-sol",
  "gpt-6-sol ",
  "gpt-6-sol\n",
  "gpt-6\tsol",
  "gpt-6-sol\u0000",
  "gpt-6-sol\u007f",
  "gpt-6-sól",
  "gpt-６",
  ".gpt",
  "-gpt",
  "_gpt",
  "gpt/6",
  "gpt:6",
  6,
  null,
  true,
  ["gpt-6-sol"],
  { name: offered },
]

describe("models.codex defaults (ruling 1)", () => {
  it("decodes an absent models and {} to the verified model", () => {
    const absent = Result.map(
      decoded(file()),
      (config) => config.models[Clients.Codex],
    )
    expect(absent).toEqual(Result.succeed(verifiedReviewProfile.model))
    expect(modelOf({})).toBe(verifiedReviewProfile.model)
    expect(defaultCodexModel).toBe(verifiedReviewProfile.model)
  })
})

describe("models.codex that decodes (ruling 1)", () => {
  it("decodes gpt-6-sol, the verified model, and 1 and 100 characters", () => {
    for (const model of [
      offered,
      verifiedReviewProfile.model,
      "g",
      "7",
      "g".repeat(100),
      "A1.b-c_d",
    ]) {
      expect(modelOf({ [Clients.Codex]: model })).toBe(model)
    }
  })
})

describe("models refused (ruling 1)", () => {
  it("refuses a models that is not an object, naming the field", () => {
    for (const models of [offered, 1, null, [offered], true]) {
      expect(refusedFile({ models })).toBe(true)
      expect(reasonOf({ models })).toMatch(/^models: /)
    }
  })
  it("refuses a key other than codex, naming it", () => {
    const other = { [Clients.Codex]: offered, [Clients.Claude]: "opus" }
    expect(reasonOf({ models: other })).toBe(
      `models: unknown key ${Clients.Claude}`,
    )
    expect(reasonOf({ models: { effort: "high" } })).toBe(
      "models: unknown key effort",
    )
  })
  it("refuses each malformed model, naming models.codex", () => {
    for (const model of malformedModels) {
      const models = { [Clients.Codex]: model }
      expect(refusedFile({ models })).toBe(true)
      expect(reasonOf({ models })).toMatch(/^models\.codex: /)
    }
  })
})

describe("an acceptedPins entry's model (ruling 2)", () => {
  it("decodes an entry with and without a model, keeping each", () => {
    const both = [entry(accepted), entry("codex-cli 0.175.0", offered)]
    expect(entriesOf(both)).toEqual(both)
  })
  it("decodes an entry naming the verified model", () => {
    const named = [entry(accepted, verifiedReviewProfile.model)]
    expect(entriesOf(named)).toEqual(named)
  })
  it("refuses each malformed model, naming its index", () => {
    for (const model of malformedModels) {
      expect(reasonOf({ acceptedPins: [entry(accepted, model)] })).toMatch(
        /^acceptedPins\[0\]\.model: /,
      )
    }
  })
  it("names index 1 for a bad model after a good entry", () => {
    for (const model of ["gpt 6", "", "gpt-6-sól"]) {
      const entries = [entry(accepted), entry("codex-cli 0.175.0", model)]
      expect(refusedFile({ acceptedPins: entries })).toBe(true)
      expect(reasonOf({ acceptedPins: entries })).toMatch(
        /^acceptedPins\[1\]\.model: /,
      )
    }
  })
  it("still refuses an unknown key beside a model", () => {
    const extra = { ...entry(accepted, offered), effort: "medium" }
    expect(reasonOf({ acceptedPins: [extra] })).toBe(
      "acceptedPins[0]: unknown key effort",
    )
  })
})

describe("duplicate accepted pairs (ruling 2)", () => {
  it("refuses an absent model beside the verified model, one version", () => {
    const verified = verifiedReviewProfile.model
    const twice = [entry(accepted), entry(accepted, verified)]
    expect(refusedFile({ acceptedPins: twice })).toBe(true)
    expect(reasonOf({ acceptedPins: twice })).toMatch(
      /^acceptedPins\[1\]\.(version|model): duplicate /,
    )
    const reversed = [entry(accepted, verified), entry(accepted)]
    expect(reasonOf({ acceptedPins: reversed })).toMatch(
      /^acceptedPins\[1\]\.(version|model): duplicate /,
    )
  })
  it("refuses the same version and model twice", () => {
    const twice = [
      entry(accepted, offered),
      entry("codex-cli 0.175.0"),
      entry(accepted, offered),
    ]
    expect(reasonOf({ acceptedPins: twice })).toMatch(
      /^acceptedPins\[2\]\.(version|model): duplicate /,
    )
  })
  it("allows one version with different models", () => {
    const pair = [entry(accepted, offered), entry(accepted)]
    expect(entriesOf(pair)).toEqual(pair)
    const three = [
      entry(accepted),
      entry(accepted, offered),
      entry(accepted, "o"),
    ]
    expect(entriesOf(three)).toEqual(three)
  })
  it("allows one model with different versions", () => {
    const later = "codex-cli 0.175.0"
    const pair = [entry(accepted, offered), entry(later, offered)]
    expect(entriesOf(pair)).toEqual(pair)
  })
})
